package br.com.pedimova.order.api.model;

import java.util.List;

import br.com.pedimova.order.domain.model.OrderStatus;

/**
 * The indicators of the panel (T03) and of a customer (T08): the OrderIndicators type of
 * the frontend, field by field.
 *
 * @param averageTicketCents null when no order is paid
 * @param byStatus the seven situations, also those without orders
 */
public record OrderIndicatorsModel(long createdOrders, long paidOrders, long paidCents, Long averageTicketCents,
		List<StatusCountModel> byStatus) {

	/** How many orders are in a situation. */
	public record StatusCountModel(OrderStatus status, long orders) {
	}

}
