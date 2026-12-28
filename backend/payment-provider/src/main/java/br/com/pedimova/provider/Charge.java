package br.com.pedimova.provider;

import java.time.Instant;
import java.util.UUID;

/**
 * A charge, as who charges sees it.
 *
 * @param reference chosen by who charges; the same one is always the same charge
 * @param id the name the provider gives it; null for a reference cancelled before any
 * charge was made with it
 * @param pixCode what the person copies to pay; only in a PIX
 * @param expiresAt until when a PIX may be paid
 * @param cardLastDigits only in a card
 * @param refusal why it was declined
 * @param transactionId of the payment or of the refusal
 */
record Charge(UUID reference, String id, Method method, Long amountCents, Status status, String pixCode,
		Instant expiresAt, String cardLastDigits, Refusal refusal, String transactionId) {

	enum Method {

		PIX, CARD

	}

	enum Status {

		/** A PIX that nobody paid yet. */
		PENDING,

		PAID, DECLINED, CANCELLED, REFUNDED

	}

	enum Refusal {

		INSUFFICIENT_LIMIT, REFUSED_BY_ISSUER,

		/** The token is not of a card, or was already used. */
		INVALID_CARD,

		/** The person refused to pay a PIX. */
		REFUSED_BY_CUSTOMER

	}

	/** Whether this is the charge that was asked for, and not another one. */
	boolean isFor(ChargeRequest request) {
		return this.method == request.method() && this.amountCents.equals(request.amountCents());
	}

}
