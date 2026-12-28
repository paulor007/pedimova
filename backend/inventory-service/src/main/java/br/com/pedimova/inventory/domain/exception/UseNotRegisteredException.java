package br.com.pedimova.inventory.domain.exception;

/**
 * The masterdata service did not confirm the use of the product, so nothing was written
 * (RN17). Trying again is safe.
 */
public class UseNotRegisteredException extends BusinessException {

	public UseNotRegisteredException(Throwable cause) {
		super("The use of the product could not be registered now, and nothing was written; try again in a moment");
		initCause(cause);
	}

}
