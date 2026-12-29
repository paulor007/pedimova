package br.com.pedimova.ops.domain.exception;

/**
 * While a session of the lab is open, only it decides about the messages it made fail
 * (RN30).
 */
public class AnotherLabSessionException extends RuntimeException {

	public AnotherLabSessionException() {
		super("This message belongs to a session of the lab that is still open");
	}

}
