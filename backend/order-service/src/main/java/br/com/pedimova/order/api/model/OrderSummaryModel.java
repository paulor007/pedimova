package br.com.pedimova.order.api.model;

import java.time.Instant;
import java.util.UUID;

import br.com.pedimova.order.domain.model.OrderStatus;
import br.com.pedimova.order.domain.model.PaymentMethod;

/**
 * A line of the list of orders (T04): the OrderSummary type of the frontend, field by
 * field.
 */
public record OrderSummaryModel(UUID id, long number, Instant createdAt, OrderCustomerModel customer, int itemCount,
		long totalCents, PaymentMethod paymentMethod, OrderStatus status) {
}
