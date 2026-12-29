package br.com.pedimova.payment.infrastructure.messaging;

import java.time.Instant;
import java.util.UUID;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.annotation.JsonRawValue;

/**
 * An event as it goes to RabbitMQ, in JSON.
 *
 * @param id the id of the event, the same however many times it is sent
 * @param type what happened, as in payment.approved; also the routing key
 * @param occurredAt when the change was made
 * @param payment what the others need of the payment, already in JSON
 * @param traceParent the trace of the change, which goes in a header; may be null
 * @param labSession the session of the lab of the payment, which goes in another; null
 * for the others
 */
record OutboxEvent(UUID id, String type, Instant occurredAt, @JsonRawValue String payment,
		@JsonIgnore String traceParent, @JsonIgnore String labSession) {

}
