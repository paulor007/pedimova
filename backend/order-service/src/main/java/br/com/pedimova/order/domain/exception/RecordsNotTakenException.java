package br.com.pedimova.order.domain.exception;

/**
 * The masterdata service did not confirm the customer and the products of a new order, so
 * nothing was written (RN17). Trying again is safe.
 */
public class RecordsNotTakenException extends BusinessException {

	public RecordsNotTakenException(Throwable cause) {
		super("The customer and the products could not be confirmed now, and nothing was written; "
				+ "try again in a moment");
		initCause(cause);
	}

}
