package br.com.pedimova.order.domain.exception;

/**
 * The key of an order already created came with another order.
 */
public class IdempotencyKeyReusedException extends BusinessException {

	public IdempotencyKeyReusedException() {
		super("This key already belongs to another order; make a new key for each one");
	}

}
