package br.com.pedimova.payment.api.model;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import br.com.pedimova.payment.domain.model.DeclineReason;
import br.com.pedimova.payment.domain.model.PaymentConfirmation;
import br.com.pedimova.payment.domain.model.PaymentMethod;
import br.com.pedimova.payment.domain.model.PaymentStatus;
import br.com.pedimova.payment.domain.model.ProviderAttempt;

/**
 * Everything about a payment (T13, RF23).
 *
 * @param nextAttemptAt when the provider is asked again; only while it made no charge
 * @param charge null while the provider made none
 * @param refund null when nothing went back
 * @param labSession the session of the lab its order was created in, by its code; null
 * for the others (RN27)
 */
public record PaymentModel(UUID id, String shortId, UUID orderId, long orderNumber, PaymentMethod method,
		long amountCents, PaymentStatus status, DeclineReason declineReason, Instant nextAttemptAt, ChargeModel charge,
		List<ProviderAttemptModel> attempts, List<ConfirmationModel> confirmations, RefundModel refund,
		Instant createdAt, Instant updatedAt, String labSession) {

	/** The charge at the provider: a PIX has a code and a deadline, and a card digits. */
	public record ChargeModel(String providerChargeId, String pixCode, Instant expiresAt, String cardLastDigits) {
	}

	/** A time the provider was asked for the charge. */
	public record ProviderAttemptModel(Instant at, ProviderAttempt.Outcome outcome, Integer responseTimeMs) {
	}

	/** A confirmation that came from the provider, the repeated ones too (RN13). */
	public record ConfirmationModel(Instant receivedAt, String providerTransactionId, PaymentConfirmation.Result result,
			PaymentConfirmation.Outcome outcome) {
	}

	/** All the money, given back. late: it had come after the end of the order (RN22). */
	public record RefundModel(Instant at, boolean late) {
	}

}
