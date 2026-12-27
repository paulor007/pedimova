package br.com.pedimova.masterdata.domain.exception;

/**
 * A product or a customer that an order or a stock movement already used is never deleted
 * (RN17): the history still points to it.
 */
public class RecordInUseException extends BusinessException {

	public RecordInUseException() {
		super("An order or a stock movement already used this record: it can be deactivated, but not deleted");
	}

}
