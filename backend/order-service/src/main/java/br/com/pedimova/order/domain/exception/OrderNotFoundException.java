package br.com.pedimova.order.domain.exception;

/**
 * No order has the number asked for.
 */
public class OrderNotFoundException extends NotFoundException {

	public OrderNotFoundException(long number) {
		super("There is no order with number " + number);
	}

}
