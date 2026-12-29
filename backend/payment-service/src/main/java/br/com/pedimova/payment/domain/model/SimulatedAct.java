package br.com.pedimova.payment.domain.model;

/**
 * What the person with the code of a PIX does, and what the provider does by itself, when
 * someone plays them in a demonstration (RF31). No real provider has this.
 */
public enum SimulatedAct {

	/** Pays it. */
	PAY,

	/** Says no to it. */
	REFUSE,

	/**
	 * Nothing: it is the provider that says once more what it had already said (RN13).
	 */
	CONFIRM_AGAIN

}
