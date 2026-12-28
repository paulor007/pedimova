package br.com.pedimova.inventory.domain.exception;

/**
 * The key of an adjustment already recorded came with another adjustment.
 */
public class IdempotencyKeyReusedException extends BusinessException {

	public IdempotencyKeyReusedException() {
		super("This key already belongs to another adjustment; make a new key for each one");
	}

}
