package br.com.pedimova.masterdata.infrastructure.messaging;

import java.time.Instant;
import java.util.UUID;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.annotation.JsonRawValue;

/**
 * An event as it goes to RabbitMQ, in JSON.
 *
 * @param id the id of the event, the same however many times it is sent
 * @param type what happened, as in product.created; also the routing key
 * @param occurredAt when the change was made
 * @param product the product after the change, already in JSON
 * @param traceParent the trace of the change, which goes in a header; may be null
 */
record OutboxEvent(UUID id, String type, Instant occurredAt, @JsonRawValue String product,
		@JsonIgnore String traceParent) {

}
