package br.com.pedimova.ops.domain.model;

/**
 * What a session of the lab can break, and only for the orders it created (RN27).
 */
public enum LabFault {

	/** The payment provider takes longer to answer than anyone waits. */
	PROVIDER_SLOW,

	/** The payment provider answers nothing but errors. */
	PROVIDER_DOWN,

	/** The payment provider says no to every card. */
	CARDS_REFUSED,

	/** No e-mail to the customer goes out. */
	MAIL_FAILING

}
