package br.com.pedimova.payment.domain.service;

import java.util.UUID;

import br.com.pedimova.payment.domain.model.ProviderCall;
import br.com.pedimova.payment.domain.model.ProviderCharge;
import br.com.pedimova.payment.domain.model.SimulatedAct;

/**
 * The payment provider, a company outside Pedimova (ADR 0025). Every method may take as
 * long as its time limit: none may be called with a transaction open. All of them throw
 * ProviderNotAnsweringException when no good answer comes.
 */
public interface Provider {

	/**
	 * Makes the call, which may have been made before.
	 * @return the charge as it is now
	 */
	ProviderCharge make(ProviderCall call);

	/**
	 * Plays the person with the code of a PIX (RF31). Only the simulated provider has
	 * this.
	 * @param labSession the session of the lab of the payment, or null
	 * @throws br.com.pedimova.payment.domain.exception.NotWaitingForPaymentException when
	 * the provider takes no such thing for this charge
	 */
	void play(UUID paymentId, SimulatedAct act, String labSession);

}
