package br.com.pedimova.payment.domain.model;

import java.time.Instant;

import jakarta.persistence.Embeddable;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;

/**
 * A row of the payment_attempt table: one time the provider was asked for the charge
 * (T13).
 *
 * @param responseTimeMs null when no answer came
 */
@Embeddable
public record ProviderAttempt(Instant attemptedAt, @Enumerated(EnumType.STRING) Outcome outcome,
		Integer responseTimeMs) {

	/** What came of it. */
	public enum Outcome {

		/** The PIX is ready to be paid. */
		CREATED,

		/** The card was charged. */
		APPROVED,

		/** The card was refused. */
		DECLINED,

		/** No answer: the charge may have been made or not. */
		TIMED_OUT,

		/** The provider answered with an error. */
		FAILED,

		/** Not even called: it has been failing again and again. */
		NOT_SENT

	}

}
