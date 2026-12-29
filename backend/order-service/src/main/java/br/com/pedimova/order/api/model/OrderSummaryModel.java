package br.com.pedimova.order.api.model;

import java.time.Instant;
import java.util.UUID;

import br.com.pedimova.order.domain.model.OrderStatus;
import br.com.pedimova.order.domain.model.PaymentMethod;

/**
 * A line of the list of orders (T04): the OrderSummary type of the frontend, field by
 * field.
 *
 * @param labSession the session of the lab the order was created in, by its code; null
 * for the others (RN27)
 */
public record OrderSummaryModel(UUID id, long number, Instant createdAt, OrderCustomerModel customer, int itemCount,
		long totalCents, PaymentMethod paymentMethod, OrderStatus status, String labSession) {
}
