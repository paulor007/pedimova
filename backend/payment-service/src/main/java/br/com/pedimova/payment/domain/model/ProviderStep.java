package br.com.pedimova.payment.domain.model;

/**
 * What is left to do at the provider. Each one may be asked again without harm.
 */
public enum ProviderStep {

	/** Make the charge (RN19). */
	CHARGE,

	/**
	 * Cancel the charge, before its payment is given up here (RN21): the provider knows
	 * whether it was paid in the meantime.
	 */
	CLOSE,

	/** Give the money back (RF22). */
	REFUND

}
