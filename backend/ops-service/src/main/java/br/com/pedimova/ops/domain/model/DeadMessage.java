package br.com.pedimova.ops.domain.model;

import java.time.Instant;
import java.util.UUID;

/**
 * A message in a dead letter queue, without its body: it may have the name and the
 * address of a customer, and nobody needs them to decide what to do with it.
 *
 * @param queue the queue it failed in
 * @param key what to call it by: its message id, which is the id of the event, or a
 * digest of its body when it came without one
 * @param eventId the event it tells; null when the id is not one of an event
 * @param type null when no event has that name
 * @param orderNumber null when it is not about an order, or cannot be read
 * @param diedAt when it failed for good; null when RabbitMQ does not say
 * @param labSession the session of the lab of its order, or null (RN27)
 */
public record DeadMessage(EventQueue queue, String key, UUID eventId, EventType type, Long orderNumber, Instant diedAt,
		String traceId, String labSession) {

}
