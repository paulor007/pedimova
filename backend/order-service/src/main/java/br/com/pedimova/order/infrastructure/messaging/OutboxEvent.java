package br.com.pedimova.order.infrastructure.messaging;

import java.time.Instant;
import java.util.UUID;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.annotation.JsonRawValue;

/**
 * An event as it goes to RabbitMQ, in JSON.
 *
 * @param id the id of the event, the same however many times it is sent
 * @param type what happened, as in order.created; also the routing key
 * @param occurredAt when the change was made
 * @param order what the others need of the order, already in JSON
 * @param traceParent the trace of the change, which goes in a header; may be null
 */
record OutboxEvent(UUID id, String type, Instant occurredAt, @JsonRawValue String order,
		@JsonIgnore String traceParent) {

}
