package br.com.pedimova.payment.domain.model;

import java.time.Instant;

import jakarta.persistence.Embeddable;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;

/**
 * A row of the payment_confirmation table: the provider said that a PIX was paid or
 * refused, and what was done with that (T13).
 *
 * @param transactionId the provider gives one to each payment: a repeated confirmation
 * has the same (RN13)
 */
@Embeddable
public record PaymentConfirmation(Instant receivedAt, String transactionId, @Enumerated(EnumType.STRING) Result result,
		@Enumerated(EnumType.STRING) Outcome outcome) {

	/** What the provider said. */
	public enum Result {

		APPROVED, DECLINED

	}

	/** What the platform did with it. */
	public enum Outcome {

		PROCESSED,

		/** It had already come, and changed nothing (RN13). */
		DUPLICATE_IGNORED,

		/** It came after the end, and the money goes back (RN22). */
		LATE_REFUNDED

	}

}
