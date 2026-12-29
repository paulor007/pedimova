package br.com.pedimova.payment.api.assembler;

import br.com.pedimova.payment.api.model.PaymentModel;
import br.com.pedimova.payment.api.model.PaymentModel.ChargeModel;
import br.com.pedimova.payment.api.model.PaymentModel.ConfirmationModel;
import br.com.pedimova.payment.api.model.PaymentModel.ProviderAttemptModel;
import br.com.pedimova.payment.api.model.PaymentModel.RefundModel;
import br.com.pedimova.payment.api.model.PaymentSummaryModel;
import br.com.pedimova.payment.domain.model.Payment;
import br.com.pedimova.payment.domain.model.PaymentConfirmation;
import br.com.pedimova.payment.domain.model.PaymentStatus;
import br.com.pedimova.payment.domain.model.ProviderAttempt;

import org.springframework.stereotype.Component;

/**
 * Turns a payment into what the screens receive: a line of the list, or all of it.
 */
@Component
public class PaymentModelAssembler {

	public PaymentSummaryModel toSummary(Payment payment) {
		return new PaymentSummaryModel(payment.getId(), payment.getShortId(), payment.getOrderNumber(),
				payment.getMethod(), payment.getAmountCents(), payment.getStatus(), payment.getExpiresAt(),
				payment.getCreatedAt(), payment.getUpdatedAt(), payment.getLabSession());
	}

	public PaymentModel toModel(Payment payment) {
		boolean waitsForTheProvider = payment.getStatus() == PaymentStatus.AWAITING_PROVIDER;
		return new PaymentModel(payment.getId(), payment.getShortId(), payment.getOrderId(), payment.getOrderNumber(),
				payment.getMethod(), payment.getAmountCents(), payment.getStatus(), payment.getDeclineReason(),
				waitsForTheProvider ? payment.getNextTryAt() : null, chargeOf(payment),
				payment.getAttempts().stream().map(PaymentModelAssembler::toModel).toList(),
				payment.getConfirmations().stream().map(PaymentModelAssembler::toModel).toList(),
				(payment.getRefundedAt() != null) ? new RefundModel(payment.getRefundedAt(), payment.getRefundLate())
						: null,
				payment.getCreatedAt(), payment.getUpdatedAt(), payment.getLabSession());
	}

	private static ChargeModel chargeOf(Payment payment) {
		return (payment.getChargeId() != null) ? new ChargeModel(payment.getChargeId(), payment.getPixCode(),
				payment.getExpiresAt(), payment.getCardLastDigits()) : null;
	}

	private static ProviderAttemptModel toModel(ProviderAttempt attempt) {
		return new ProviderAttemptModel(attempt.attemptedAt(), attempt.outcome(), attempt.responseTimeMs());
	}

	private static ConfirmationModel toModel(PaymentConfirmation confirmation) {
		return new ConfirmationModel(confirmation.receivedAt(), confirmation.transactionId(), confirmation.result(),
				confirmation.outcome());
	}

}
