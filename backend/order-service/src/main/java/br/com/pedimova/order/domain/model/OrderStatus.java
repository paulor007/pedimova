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

	CANCELLED

}
