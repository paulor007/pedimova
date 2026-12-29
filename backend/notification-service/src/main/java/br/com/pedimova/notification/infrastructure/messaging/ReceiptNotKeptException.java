package br.com.pedimova.notification.infrastructure.messaging;

/**
 * RabbitMQ did not say that it keeps what the trail of the events should know. The
 * message it is about is still in its own queue.
 */
class ReceiptNotKeptException extends RuntimeException {

	ReceiptNotKeptException(Throwable cause) {
		super("RabbitMQ does not keep the receipt of the message", cause);
	}

}
