package br.com.pedimova.payment.domain.exception;

import java.util.UUID;

/**
 * No payment has the id, or is of the order, asked for.
 */
public class PaymentNotFoundException extends NotFoundException {

	public PaymentNotFoundException(UUID id) {
		super("There is no payment with id " + id);
	}

	public PaymentNotFoundException(long orderNumber) {
		super("Order " + orderNumber + " has no payment");
	}

}
