package br.com.pedimova.payment.domain.exception;

/**
 * What was asked for does not exist. Not named EntityNotFoundException, which JPA already
 * uses for something else.
 */
public abstract class NotFoundException extends BusinessException {

	protected NotFoundException(String message) {
		super(message);
	}

}
