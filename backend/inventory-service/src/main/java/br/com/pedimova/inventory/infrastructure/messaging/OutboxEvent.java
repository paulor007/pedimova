package br.com.pedimova.inventory.infrastructure.messaging;

import java.time.Instant;
import java.util.UUID;

import com.fasterxml.jackson.annotation.JsonRawValue;

/**
 * An event as it goes to RabbitMQ, in JSON.
 *
 * @param id the id of the event, the same however many times it is sent
 * @param type what happened, as in stock.reserved; also the routing key
 * @param occurredAt when the change was made
 * @param reservation the order it is about, already in JSON
 */
record OutboxEvent(UUID id, String type, Instant occurredAt, @JsonRawValue String reservation) {

}
