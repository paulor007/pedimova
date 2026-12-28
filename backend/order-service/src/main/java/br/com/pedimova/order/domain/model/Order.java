package br.com.pedimova.order.domain.model;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.UUID;

import br.com.pedimova.order.domain.exception.TransitionNotAllowedException;
import br.com.pedimova.order.domain.model.OrderDraft.Line;
import jakarta.persistence.CascadeType;
import jakarta.persistence.CollectionTable;
import jakarta.persistence.Column;
import jakarta.persistence.ElementCollection;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.OneToMany;
import jakarta.persistence.OrderBy;
import jakarta.persistence.OrderColumn;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import org.hibernate.Hibernate;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.Generated;
import org.hibernate.annotations.SourceType;
import org.hibernate.annotations.UpdateTimestamp;
import org.hibernate.annotations.UuidGenerator;

/**
 * An order, with its items and its history (RF12 to RF16). This service owns its status
 * (RN23). In queries it goes by CustomerOrder, because order is a word of JPQL.
 */
@Entity(name = "CustomerOrder")
@Table(name = "customer_order")
public class Order {

	@Id
	@UuidGenerator(style = UuidGenerator.Style.VERSION_7)
	private UUID id;

	// It comes from the table when the row is written (RN05).
	@Generated
	@Column(insertable = false, updatable = false)
	private long number;

	private UUID customerId;

	private String customerName;

	private String customerEmail;

	@ElementCollection
	@CollectionTable(name = "order_item", joinColumns = @JoinColumn(name = "order_id"))
	@OrderColumn(name = "line")
	private List<OrderItem> items = new ArrayList<>();

	@OneToMany(mappedBy = "order", cascade = CascadeType.PERSIST)
	@OrderBy("position")
	private List<OrderChange> history = new ArrayList<>();

	@Enumerated(EnumType.STRING)
	private PaymentMethod paymentMethod;

	@Enumerated(EnumType.STRING)
	private OrderStatus status;

	@Enumerated(EnumType.STRING)
	private CancellationReason cancellationReason;

	private int itemCount;

	private long totalCents;

	private UUID idempotencyKey;

	private String createdBy;

	@CreationTimestamp(source = SourceType.DB)
	private Instant createdAt;

	@UpdateTimestamp(source = SourceType.DB)
	private Instant updatedAt;

	// Hibernate adds 1 at every change and writes the change only if the row still has
	// the version read.
	@Version
	private long version;

	// JPA builds the object empty and then fills its fields from the row.
	protected Order() {
	}

	/**
	 * A new order, pending, with the price, the SKU and the name of each product copied
	 * from the records (RN03).
	 * @param key the key the client made for this order (RN12)
	 */
	public Order(OrderDraft draft, OrderRecords records, Account account, UUID key) {
		this.customerId = records.customer().id();
		this.customerName = records.customer().name();
		this.customerEmail = records.customer().email();
		for (Line line : draft.lines()) {
			this.items.add(new OrderItem(records.products().get(line.productId()), line.quantity()));
		}
		this.paymentMethod = draft.paymentMethod();
		this.itemCount = this.items.stream().mapToInt(OrderItem::getQuantity).reduce(0, Math::addExact);
		// RN04: version 1 has no freight and no discount.
		this.totalCents = this.items.stream().mapToLong(OrderItem::subtotalCents).reduce(0, Math::addExact);
		this.idempotencyKey = key;
		this.createdBy = account.id();
		this.status = OrderStatus.PENDING;
		this.history.add(OrderChange.by(account, this, null));
	}

	/** Whether this is the order the account asked for, and not another one. */
	public boolean isWhatWasAsked(OrderDraft draft, Account account) {
		List<Line> lines = this.items.stream()
			.map((item) -> new Line(item.getProductId(), item.getQuantity()))
			.toList();
		return this.createdBy.equals(account.id())
				&& new OrderDraft(this.customerId, lines, this.paymentMethod).equals(draft);
	}

	/** The stock holds every unit (RN07), and the customer may pay. */
	public void awaitPayment() {
		moveTo(OrderStatus.AWAITING_PAYMENT, OrderStatus.PENDING);
		this.history.add(OrderChange.by(PlatformArea.INVENTORY, this));
	}

	/** Some product is short: the stock holds nothing, and the order ends (RN07). */
	public void cancelForLackOfStock() {
		moveTo(OrderStatus.CANCELLED, OrderStatus.PENDING);
		this.cancellationReason = CancellationReason.INSUFFICIENT_STOCK;
		this.history.add(OrderChange.by(PlatformArea.INVENTORY, this));
	}

	/**
	 * A person gives the order up, before it is paid. Once it is paid there is money to
	 * give back, which comes with the payments.
	 * @param reason what the person wrote
	 */
	public void cancel(Account account, String reason) {
		moveTo(OrderStatus.CANCELLED, OrderStatus.PENDING, OrderStatus.AWAITING_PAYMENT);
		this.cancellationReason = CancellationReason.USER_REQUEST;
		this.history.add(OrderChange.by(account, this, reason));
	}

	// RN16: only from where the flow allows. The table refuses the rest too.
	private void moveTo(OrderStatus next, OrderStatus... from) {
		if (!List.of(from).contains(this.status)) {
			throw new TransitionNotAllowedException(this.number, this.status, next);
		}
		this.status = next;
	}

	/** Reads the items and the history, for who uses them after the transaction. */
	public Order whole() {
		Hibernate.initialize(this.items);
		Hibernate.initialize(this.history);
		return this;
	}

	public UUID getId() {
		return this.id;
	}

	/** The number people use, such as 1042 (RN05). */
	public long getNumber() {
		return this.number;
	}

	public UUID getCustomerId() {
		return this.customerId;
	}

	public String getCustomerName() {
		return this.customerName;
	}

	public String getCustomerEmail() {
		return this.customerEmail;
	}

	public List<OrderItem> getItems() {
		return Collections.unmodifiableList(this.items);
	}

	/** Every status the order went through, the oldest first. */
	public List<OrderChange> getHistory() {
		return Collections.unmodifiableList(this.history);
	}

	public PaymentMethod getPaymentMethod() {
		return this.paymentMethod;
	}

	public OrderStatus getStatus() {
		return this.status;
	}

	/** Why it was cancelled; null while it was not. */
	public CancellationReason getCancellationReason() {
		return this.cancellationReason;
	}

	/** Units of every item: 12 for 10 pots and 2 bottles. */
	public int getItemCount() {
		return this.itemCount;
	}

	/** The sum of the items (RN04). */
	public long getTotalCents() {
		return this.totalCents;
	}

	public Instant getCreatedAt() {
		return this.createdAt;
	}

	public Instant getUpdatedAt() {
		return this.updatedAt;
	}

	public long getVersion() {
		return this.version;
	}

}
