package br.com.pedimova.masterdata.domain.exception;

/**
 * A value that must be unique, such as a SKU, is already in another record.
 */
public abstract class ValueInUseException extends BusinessException {

	private final String field;

	protected ValueInUseException(String field, String message) {
		super(message);
		this.field = field;
	}

	/**
	 * The property that holds the value, with the name it has in the domain and the API.
	 */
	public String getField() {
		return this.field;
	}

}
