package br.com.pedimova.ops.domain.service;

import java.util.List;
import java.util.function.Consumer;

import br.com.pedimova.ops.domain.model.DeadMessage;
import br.com.pedimova.ops.domain.model.EventQueue;

/**
 * The dead letter queues of RabbitMQ. A message leaves one only when someone decides what
 * to do with it; whatever goes wrong meanwhile, it stays there. When RabbitMQ does not
 * answer, every method throws BrokerUnavailableException.
 */
public interface DeadLetterQueues {

	/** How many messages there are in all of them. */
	int count();

	/** The oldest messages of each queue, left where they are. */
	List<DeadMessage> read(int limitOfEachQueue);

	/**
	 * Holds a message while someone decides about it, and takes it out of the queue once
	 * the decision returns. If it throws, the message stays in the queue.
	 * @throws br.com.pedimova.ops.domain.exception.DeadMessageNotFoundException when the
	 * message is not there
	 */
	void take(EventQueue queue, String key, Consumer<HeldMessage> decision);

	/**
	 * A message out of reach of everybody else.
	 */
	interface HeldMessage {

		DeadMessage message();

		/** Puts it back in the queue it failed in, as it came the first time. */
		void sendBack();

	}

}
