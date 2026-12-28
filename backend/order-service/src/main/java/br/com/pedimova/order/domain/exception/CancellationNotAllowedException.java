package br.com.pedimova.order.domain.exception;

import br.com.pedimova.order.core.security.AccessProfile;
import br.com.pedimova.order.domain.model.OrderStatus;

/**
 * The profile of the person does not cancel an order in the status it is in: one that is
 * paid takes money back, and one that is not is still a sale (RF02, RF17).
 */
public class CancellationNotAllowedException extends BusinessException {

	public CancellationNotAllowedException(long number, OrderStatus status, AccessProfile profile) {
		super("Order " + number + " is " + status + ", and " + profile + " does not cancel it");
	}

}
