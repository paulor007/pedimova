package br.com.pedimova.payment.domain.model;

import java.util.UUID;

/**
 * What an order asks to be charged.
 *
 * @param cardToken what the card was exchanged for; null for a PIX
 * @param labSession the session of the lab the order was created in (RN27), or null
 */
public record PaymentRequest(UUID orderId, long orderNumber, PaymentMethod method, long amountCents, String cardToken,
		String labSession) {

	// Whoever prints it does not print the token.
	@Override
	public String toString() {
		return "PaymentRequest[orderNumber=" + this.orderNumber + "]";
	}

}
