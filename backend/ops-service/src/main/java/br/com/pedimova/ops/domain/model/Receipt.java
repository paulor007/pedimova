package br.com.pedimova.ops.domain.model;

import java.time.Instant;
import java.util.Objects;
import java.util.UUID;

/**
 * What a service says of an event after it tried its part.
 *
 * @param attempts how many there were; null when the service does not count them
 * @param nextTryAt when the next one is due; null when the service does not say
 * @param reason why it failed, as a code; null when it did not
 */
public record Receipt(UUID eventId, EventQueue queue, DeliveryStatus status, Integer attempts, Instant nextTryAt,
		String reason, Instant at) {

	public Receipt {
		Objects.requireNonNull(eventId, "a receipt is always about an event");
		Objects.requireNonNull(queue, "a receipt always comes from a queue");
		Objects.requireNonNull(status, "a receipt always says how it ended");
		Objects.requireNonNull(at, "a receipt always says when");
	}

}
