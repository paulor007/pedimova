package br.com.pedimova.payment.domain.model;

import java.util.UUID;

/**
 * A call to make to the provider.
 *
 * @param paymentId also the key of the charge there: asking again never charges twice
 * (RN19)
 * @param cardToken only for the charge of a card
 * @param traceParent the trace of the request that started the payment; may be null
 * @param labSession the session of the lab of its order, or null
 */
public record ProviderCall(UUID paymentId, ProviderStep step, PaymentMethod method, long amountCents, String cardToken,
		String traceParent, String labSession) {

	// Whoever prints it does not print the token.
	@Override
	public String toString() {
		return "ProviderCall[paymentId=" + this.paymentId + ", step=" + this.step + "]";
	}

}
