package br.com.pedimova.order.domain.exception;

import br.com.pedimova.order.domain.model.OrderStatus;

/**
 * The order cannot go from the status it is in to the one asked for (RN15, RN16).
 */
public class TransitionNotAllowedException extends BusinessException {

	public TransitionNotAllowedException(long number, OrderStatus from, OrderStatus to) {
		super("Order " + number + " is " + from + " and cannot go to " + to);
	}

}
