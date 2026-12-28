package br.com.pedimova.inventory.infrastructure.messaging;

import java.util.List;
import java.util.Objects;
import java.util.UUID;

import br.com.pedimova.inventory.domain.model.OrderToReserve;

/**
 * An event of the order service about an order, as it comes from RabbitMQ. A field this
 * service does not use may be there; one it needs may not be missing.
 */
record OrderEvent(UUID id, String type, Order order) {

	OrderEvent {
		Objects.requireNonNull(id, "id");
		Objects.requireNonNull(type, "type");
		Objects.requireNonNull(order, "order");
	}

	record Order(UUID id, Long number, List<Item> items) {

		Order {
			Objects.requireNonNull(id, "order.id");
			Objects.requireNonNull(number, "order.number");
			Objects.requireNonNull(items, "order.items");
		}

		OrderToReserve toReserve() {
			return new OrderToReserve(this.id, this.number,
					this.items.stream()
						.map((item) -> new OrderToReserve.Line(item.productId(), item.quantity()))
						.toList());
		}

	}

	record Item(UUID productId, Integer quantity) {

		Item {
			Objects.requireNonNull(productId, "order.items.productId");
			Objects.requireNonNull(quantity, "order.items.quantity");
		}

	}

}
