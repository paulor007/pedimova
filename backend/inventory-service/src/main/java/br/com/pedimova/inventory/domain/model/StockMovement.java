package br.com.pedimova.inventory.domain.model;

import java.time.Instant;
import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import org.hibernate.annotations.Generated;
import org.hibernate.annotations.UuidGenerator;

/**
 * A row of the stock_movement table: one line of the history of the stock (RF10), written
 * once. Nothing here changes one, and a trigger of the table refuses it.
 */
@Entity
public class StockMovement {

	@Id
	@UuidGenerator(style = UuidGenerator.Style.VERSION_7)
	private UUID id;

	// Both come from the table when the row is written.
	@Generated
	@Column(insertable = false)
	private long position;

	@Generated
	@Column(insertable = false)
	private Instant occurredAt;

	@ManyToOne(fetch = FetchType.LAZY, optional = false)
	@JoinColumn(name = "product_id")
	private StockItem item;

	@Enumerated(EnumType.STRING)
	private MovementKind kind;

	@Enumerated(EnumType.STRING)
	private AdjustmentType adjustmentType;

	@Enumerated(EnumType.STRING)
	private Direction direction;

	private int quantity;

	private int availableAfter;

	private String reason;

	private String accountId;

	private String accountName;

	private UUID idempotencyKey;

	// JPA builds the object empty and then fills its fields from the row.
	protected StockMovement() {
	}

	/**
	 * The line of an adjustment that the product has just taken.
	 * @param key the key the client made for this adjustment
	 */
	public StockMovement(StockItem item, Adjustment adjustment, Account account, UUID key) {
		this.item = item;
		this.kind = MovementKind.ADJUSTMENT;
		this.adjustmentType = adjustment.type();
		this.direction = adjustment.direction();
		this.quantity = adjustment.quantity();
		this.availableAfter = item.getAvailable();
		this.reason = adjustment.reason();
		this.accountId = account.id();
		this.accountName = account.name();
		this.idempotencyKey = key;
	}

	/** Whether this line is what the account asked for, and not something else. */
	public boolean records(Adjustment adjustment, Account account) {
		return this.accountId.equals(account.id()) && new Adjustment(this.item.getProductId(), this.adjustmentType,
				this.direction, this.quantity, this.reason)
			.equals(adjustment);
	}

	public UUID getId() {
		return this.id;
	}

	public Instant getOccurredAt() {
		return this.occurredAt;
	}

	public StockItem getItem() {
		return this.item;
	}

	public MovementKind getKind() {
		return this.kind;
	}

	public AdjustmentType getAdjustmentType() {
		return this.adjustmentType;
	}

	public Direction getDirection() {
		return this.direction;
	}

	public int getQuantity() {
		return this.quantity;
	}

	public int getAvailableAfter() {
		return this.availableAfter;
	}

	public String getReason() {
		return this.reason;
	}

	public String getAccountName() {
		return this.accountName;
	}

}
