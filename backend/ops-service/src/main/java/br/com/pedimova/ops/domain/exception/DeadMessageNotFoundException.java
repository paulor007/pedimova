package br.com.pedimova.ops.domain.exception;

/**
 * The message is not in the dead letter queue: somebody already sent it back or discarded
 * it, or it never was there.
 */
public class DeadMessageNotFoundException extends NotFoundException {

	public DeadMessageNotFoundException() {
		super("This message is no longer in the dead letter queue");
	}

}
