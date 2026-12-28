package br.com.pedimova.order.infrastructure.messaging;

import java.util.Objects;
import java.util.UUID;

/**
 * An answer of the inventory service about the units of an order, as it comes from
 * RabbitMQ. A field this service does not use may be there; one it needs may not be
 * missing.
 */
record StockEvent(UUID id, String type, Reservation reservation) {

	StockEvent {
		Objects.requireNonNull(id, "id");
		Objects.requireNonNull(type, "type");
		Objects.requireNonNull(reservation, "reservation");
	}

	record Reservation(UUID orderId) {

		Reservation {
			Objects.requireNonNull(orderId, "reservation.orderId");
		}

	}

}
