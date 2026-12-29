package br.com.pedimova.ops.domain.exception;

/**
 * Who asks has no session of the lab, or has one that is over.
 */
public class LabSessionNotOpenException extends RuntimeException {

	public LabSessionNotOpenException() {
		super("There is no open session of the lab in this request");
	}

}
