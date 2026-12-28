package br.com.pedimova.order.domain.exception;

/**
 * The customer of a new order does not exist or is inactive (RN01).
 */
public class CustomerUnavailableException extends BusinessException {

	public CustomerUnavailableException() {
		super("The customer does not exist or is inactive");
	}

}
