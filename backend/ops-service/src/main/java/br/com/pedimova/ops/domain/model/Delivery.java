package br.com.pedimova.ops.domain.model;

import java.time.Instant;
import java.util.UUID;

/**
 * An event in one of the services it goes to.
 *
 * @param attempts how many there were; null when the service does not count them
 * @param nextTryAt when the next one is due; null when there is none
 * @param reason why the last attempt failed, as a code; null when it did not
 * @param updatedAt when the service said so; for a WAITING one, when the event came
 * @param decidedBy who sent the message back or discarded it; null when nobody did
 */
public record Delivery(UUID eventId, EventQueue queue, DeliveryStatus status, Integer attempts, Instant nextTryAt,
		String reason, Instant updatedAt, String decidedBy, Instant decidedAt) {

}
