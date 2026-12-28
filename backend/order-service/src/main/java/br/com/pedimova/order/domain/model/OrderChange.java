package br.com.pedimova.order.domain.model;

import java.time.Instant;

import br.com.pedimova.order.core.security.AccessProfile;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import org.hibernate.annotations.Generated;

/**
 * A row of the order_history table: a status the order went to, when, by whom and why
 * (RN16). It was a person, with an account, or a part of the platform, with an area.
 * Written once: nothing here changes one, and a trigger of the table refuses it.
 */
@Entity
@Table(name = "order_history")
public class OrderChange {

	@Id
	@GeneratedValue(strategy = GenerationType.IDENTITY)
	private Long position;

	@ManyToOne(fetch = FetchType.LAZY, optional = false)
	@JoinColumn(name = "order_id")
	private Order order;

	@Enumerated(EnumType.STRING)
	private OrderStatus status;

	@Generated
	@Column(insertable = false)
	private Instant occurredAt;

	private String accountId;

	private String accountName;

	@Enumerated(EnumType.STRING)
	private AccessProfile accountProfile;

	@Enumerated(EnumType.STRING)
	private PlatformArea area;

	private String note;

	// JPA builds the object empty and then fills its fields from the row.
	protected OrderChange() {
	}

	private OrderChange(Order order) {
		this.order = order;
		this.status = order.getStatus();
	}

	/** The status the order has now, and the person who brought it there. */
	static OrderChange by(Account account, Order order, String note) {
		OrderChange change = new OrderChange(order);
		change.accountId = account.id();
		change.accountName = account.name();
		change.accountProfile = account.profile();
		change.note = note;
		return change;
	}

	/**
	 * The status the order has now, and the part of the platform that brought it there.
	 */
	static OrderChange by(PlatformArea area, Order order) {
		OrderChange change = new OrderChange(order);
		change.area = area;
		return change;
	}

	public OrderStatus getStatus() {
		return this.status;
	}

	public Instant getOccurredAt() {
		return this.occurredAt;
	}

	/** The name of the person; null when it was the platform. */
	public String getAccountName() {
		return this.accountName;
	}

	/** The profile the person had then; null when it was the platform. */
	public AccessProfile getAccountProfile() {
		return this.accountProfile;
	}

	/** The part of the platform; null when it was a person. */
	public PlatformArea getArea() {
		return this.area;
	}

	/** What the person wrote; null when there is nothing. */
	public String getNote() {
		return this.note;
	}

}
