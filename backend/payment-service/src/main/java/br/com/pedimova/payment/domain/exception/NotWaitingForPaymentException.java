package br.com.pedimova.payment.domain.exception;

import java.util.UUID;

/**
 * The provider takes no payment for this charge: it was already paid, or closed.
 */
public class NotWaitingForPaymentException extends BusinessException {

	public NotWaitingForPaymentException(UUID id) {
		super("Payment " + id + " is not waiting to be paid");
	}

}
