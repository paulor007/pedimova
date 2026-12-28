package br.com.pedimova.notification.infrastructure.messaging;

/**
 * RabbitMQ did not say that it keeps a message that should wait for its next try. The
 * message is still in its own queue, and is not lost.
 */
class RetryNotKeptException extends RuntimeException {

	RetryNotKeptException(Throwable cause) {
		super("RabbitMQ does not keep the message for its next try", cause);
	}

}
