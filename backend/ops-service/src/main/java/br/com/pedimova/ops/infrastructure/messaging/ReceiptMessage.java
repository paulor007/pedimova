package br.com.pedimova.ops.infrastructure.messaging;

import java.time.Instant;
import java.util.UUID;

import br.com.pedimova.ops.domain.model.DeliveryStatus;
import br.com.pedimova.ops.domain.model.EventQueue;
import br.com.pedimova.ops.domain.model.Receipt;

/**
 * What a service sends after it tried its part in an event, as the message has it
 * (Receipts, in each service).
 */
record ReceiptMessage(UUID eventId, String queue, DeliveryStatus status, Integer attempts, Instant nextTryAt,
		String reason, Instant at) {

	/** The type of the message, where an event has its own name. */
	static final String TYPE = "receipt";

	Receipt toReceipt() {
		// The other two are of this service alone.
		if (this.status == DeliveryStatus.WAITING || this.status == DeliveryStatus.DISCARDED) {
			throw new IllegalArgumentException("No service says that of an event");
		}
		EventQueue from = EventQueue.named(this.queue).orElseThrow(() -> new IllegalArgumentException("Unknown queue"));
		return new Receipt(this.eventId, from, this.status, this.attempts, this.nextTryAt, this.reason, this.at);
	}

}
