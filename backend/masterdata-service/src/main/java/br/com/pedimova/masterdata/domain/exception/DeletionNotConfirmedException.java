package br.com.pedimova.masterdata.domain.exception;

/**
 * The confirmation of a deletion does not name the record (RN17). The message says what
 * was expected, never its value: the document of a customer is personal data, and the
 * right SKU in the answer would make the confirmation worthless.
 */
public class DeletionNotConfirmedException extends BusinessException {

	public DeletionNotConfirmedException(String expected) {
		super("The deletion was not confirmed: the confirmation has to be " + expected);
	}

}
