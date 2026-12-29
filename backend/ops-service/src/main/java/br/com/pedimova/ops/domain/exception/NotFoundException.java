package br.com.pedimova.ops.domain.exception;

/**
 * What was asked for does not exist, or no longer does.
 */
public abstract class NotFoundException extends RuntimeException {

	protected NotFoundException(String message) {
		super(message);
	}

}
