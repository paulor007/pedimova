package br.com.pedimova.payment.domain.model;

/**
 * Why a payment was declined; the order is cancelled for a different reason in each case.
 */
public enum DeclineReason {

	/** The card, or the person, refused it (RN11). */
	REFUSED,

	/** The provider made no charge in time (RN20). */
	PROVIDER_UNAVAILABLE

}
