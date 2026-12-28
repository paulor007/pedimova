package br.com.pedimova.payment.domain.model;

import java.time.Instant;

/**
 * A charge as the provider has it now, which is the answer to every call.
 *
 * @param id null when it was cancelled before it was ever made
 * @param pixCode only in a PIX
 * @param expiresAt until when the PIX may be paid
 * @param cardLastDigits only in a card
 * @param transactionId of the payment or of the refusal
 */
public record ProviderCharge(State state, String id, String pixCode, Instant expiresAt, String cardLastDigits,
		String transactionId) {

	/** The situations a charge has there. */
	public enum State {

		PENDING, PAID, DECLINED, CANCELLED, REFUNDED

	}

}
