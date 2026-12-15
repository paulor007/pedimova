package br.com.pedimova.masterdata.domain.exception;

/**
 * The CPF or CNPJ already belongs to another customer (RN17). The message does not repeat
 * the document: it is personal data, and the client that sent it knows which one it is.
 */
public class DocumentInUseException extends ValueInUseException {

	public DocumentInUseException() {
		super("document", "There is already a customer with this document");
	}

}
