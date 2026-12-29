package br.com.pedimova.payment.api.model;

import java.time.Instant;
import java.util.UUID;

import br.com.pedimova.payment.domain.model.PaymentMethod;
import br.com.pedimova.payment.domain.model.PaymentStatus;

/**
 * A line of the list of payments (T12): the PaymentSummary type of the frontend, field by
 * field.
 *
 * @param expiresAt until when a PIX can be paid; null for a card, and while there is no
 * charge
 * @param labSession the session of the lab its order was created in, by its code; null
 * for the others (RN27)
 */
public record PaymentSummaryModel(UUID id, String shortId, long orderNumber, PaymentMethod method, long amountCents,
		PaymentStatus status, Instant expiresAt, Instant createdAt, Instant updatedAt, String labSession) {
}
