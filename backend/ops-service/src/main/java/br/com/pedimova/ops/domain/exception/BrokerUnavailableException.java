package br.com.pedimova.ops.domain.exception;

/**
 * RabbitMQ did not answer. Every message stays where it was.
 */
public class BrokerUnavailableException extends RuntimeException {

	public BrokerUnavailableException(Throwable cause) {
		super("RabbitMQ does not answer now; no message was lost", cause);
	}

}
