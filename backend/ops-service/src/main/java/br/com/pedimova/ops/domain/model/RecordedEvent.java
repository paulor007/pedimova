package br.com.pedimova.ops.domain.model;

import java.time.Instant;
import java.util.UUID;

/**
 * An event of the trail (RF27).
 *
 * @param id the id of the event, the same in every service
 * @param orderNumber the order it is about; null when it is about a product
 * @param traceId what Jaeger knows the whole request by; null when it had no trace
 * @param content the message, in JSON, without what could tell who the customer is
 * (EventContent)
 */
public record RecordedEvent(UUID id, EventType type, Long orderNumber, Instant occurredAt, String traceId,
		String content) {

}
