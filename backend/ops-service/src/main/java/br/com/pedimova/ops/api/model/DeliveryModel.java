package br.com.pedimova.ops.api.model;

import java.time.Instant;

import br.com.pedimova.ops.domain.model.Delivery;
import br.com.pedimova.ops.domain.model.DeliveryStatus;
import br.com.pedimova.ops.domain.model.PlatformService;

/**
 * How an event stands in a service it goes to.
 *
 * @param queue the queue the service reads, as in inventory.orders
 * @param attempts how many there were; null when the service does not count them
 * @param nextTryAt when the next one is due; null when there is none
 * @param reason why the last attempt failed, as a code; null when it did not
 * @param decidedBy who sent the message back or discarded it; null when nobody did
 */
public record DeliveryModel(String queue, PlatformService service, DeliveryStatus status, Integer attempts,
		Instant nextTryAt, String reason, Instant updatedAt, String decidedBy, Instant decidedAt) {

	static DeliveryModel of(Delivery delivery) {
		return new DeliveryModel(delivery.queue().queueName(), delivery.queue().service(), delivery.status(),
				delivery.attempts(), delivery.nextTryAt(), delivery.reason(), delivery.updatedAt(),
				delivery.decidedBy(), delivery.decidedAt());
	}

}
