package br.com.pedimova.payment.domain.exception;

import java.util.UUID;

/**
 * Only the session of the lab that created an order plays its customer (RN27).
 */
public class AnotherLabSessionException extends BusinessException {

	public AnotherLabSessionException(UUID id) {
		super("Payment " + id + " is not of the session of the lab that asks for this");
	}

}
