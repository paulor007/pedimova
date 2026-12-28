package br.com.pedimova.payment.api.model;

import java.time.Instant;
import java.util.UUID;

import br.com.pedimova.payment.domain.model.PaymentMethod;
import br.com.pedimova.payment.domain.model.PaymentStatus;

/**
 * A line of the list of payments (T12): the PaymentSummary type of the frontend, field by
 * field.
 */
public record PaymentSummaryModel(UUID id, String shortId, long orderNumber, PaymentMethod method, long amountCents,
		PaymentStatus status, Instant createdAt, Instant updatedAt) {
}
