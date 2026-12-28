package br.com.pedimova.payment.domain.exception;

import java.util.UUID;

import br.com.pedimova.payment.domain.model.PaymentStatus;

/**
 * The provider confirmed a payment that does not wait for it, or not yet: it may come
 * before the answer that made the charge is written down. Nothing is changed, and the
 * provider sends it again later.
 */
public class ConfirmationNotExpectedException extends BusinessException {

	public ConfirmationNotExpectedException(UUID id, PaymentStatus status) {
		super("Payment " + id + " is " + status + " and expects no such confirmation");
	}

}
