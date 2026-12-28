package br.com.pedimova.payment.domain.model;

/**
 * The situations of a payment, from the functional specification.
 */
public enum PaymentStatus {

	/** Written down, and the provider has not made the charge yet (RN19, RN20). */
	AWAITING_PROVIDER,

	/** The PIX may be paid until its deadline (RN10). */
	AWAITING_PAYMENT,

	APPROVED,

	/** Refused, or never charged in time: the reason tells which. */
	DECLINED,

	EXPIRED, CANCELLED, REFUNDED

}
