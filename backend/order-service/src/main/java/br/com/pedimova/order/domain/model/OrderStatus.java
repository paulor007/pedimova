package br.com.pedimova.order.domain.model;

/**
 * The situations of an order (functional specification, section 4).
 */
public enum OrderStatus {

	/** Created, waiting for the stock to answer. */
	PENDING,

	/** The stock holds its units; the customer has not paid yet. */
	AWAITING_PAYMENT,

	PAID,

	/** Someone is putting it together in the warehouse. */
	PICKING,

	SHIPPED,

	DELIVERED,

	CANCELLED;

	/** Whether the order is paid for, and the money stays. */
	public boolean isPaid() {
		return switch (this) {
			case PAID, PICKING, SHIPPED, DELIVERED -> true;
			case PENDING, AWAITING_PAYMENT, CANCELLED -> false;
		};
	}

}
