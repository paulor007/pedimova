package br.com.pedimova.masterdata.domain.exception;

/**
 * A rule of the domain refused what was asked. The message is for developers; each
 * subclass carries what a screen needs to explain the refusal in its own words.
 */
public abstract class BusinessException extends RuntimeException {

	protected BusinessException(String message) {
		super(message);
	}

}
