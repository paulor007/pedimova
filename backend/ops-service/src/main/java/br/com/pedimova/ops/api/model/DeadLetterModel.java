package br.com.pedimova.ops.api.model;

import java.time.Instant;
import java.util.UUID;

import br.com.pedimova.ops.domain.model.DeadLetter;
import br.com.pedimova.ops.domain.model.Delivery;
import br.com.pedimova.ops.domain.model.EventType;
import br.com.pedimova.ops.domain.model.PlatformService;

/**
 * A message that failed for good. It has nothing of the customer.
 *
 * @param queue the queue it failed in, as in inventory.orders
 * @param key what the routes call the message by
 * @param service the service that could not deal with it
 * @param eventId the event it tells, to be read in the trail; null when it is not there
 * @param type null when it is no event known here
 * @param orderNumber null when it is not about an order
 * @param diedAt when it failed for good; null when RabbitMQ does not say
 * @param reason why, as a code; null when the service said nothing
 * @param attempts how many there were; null when the service does not count them
 * @param traceId null when it had no trace
 * @param labSession the session of the lab of its order, by its code; null for the others
 * @param reserved whether another session of the lab, still open, is the one to decide
 */
public record DeadLetterModel(String queue, String key, PlatformService service, UUID eventId, EventType type,
		Long orderNumber, Instant diedAt, String reason, Integer attempts, String traceId, String labSession,
		boolean reserved) {

	static DeadLetterModel of(DeadLetter deadLetter) {
		Delivery delivery = deadLetter.delivery();
		return new DeadLetterModel(deadLetter.message().queue().queueName(), deadLetter.message().key(),
				deadLetter.message().queue().service(), deadLetter.recorded() ? deadLetter.message().eventId() : null,
				deadLetter.message().type(), deadLetter.message().orderNumber(), deadLetter.message().diedAt(),
				(delivery != null) ? delivery.reason() : null, (delivery != null) ? delivery.attempts() : null,
				deadLetter.message().traceId(), deadLetter.message().labSession(), deadLetter.reserved());
	}

}
