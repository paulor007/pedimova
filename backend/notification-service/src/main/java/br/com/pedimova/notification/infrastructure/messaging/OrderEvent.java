package br.com.pedimova.notification.infrastructure.messaging;

import java.time.Instant;
import java.util.Objects;
import java.util.UUID;

import br.com.pedimova.notification.domain.model.CancellationReason;
import br.com.pedimova.notification.domain.model.NotificationKind;
import br.com.pedimova.notification.domain.model.OrderNews;

/**
 * An event of the order service about an order, as it comes from RabbitMQ. A field this
 * service does not use may be there; one it needs may not be missing.
 */
record OrderEvent(UUID id, String type, Instant occurredAt, Order order) {

	OrderNews toNews() {
		Objects.requireNonNull(this.order, "order");
		Customer customer = Objects.requireNonNull(this.order.customer(), "order.customer");
		NotificationKind kind = kindOf(Objects.requireNonNull(this.type, "type"));
		if (kind == NotificationKind.ORDER_CANCELLED) {
			Objects.requireNonNull(this.order.cancellationReason(), "order.cancellationReason");
		}
		return new OrderNews(Objects.requireNonNull(this.id, "id"), kind,
				Objects.requireNonNull(this.occurredAt, "occurredAt"),
				Objects.requireNonNull(this.order.id(), "order.id"),
				Objects.requireNonNull(this.order.number(), "order.number"),
				Objects.requireNonNull(customer.name(), "order.customer.name"),
				Objects.requireNonNull(customer.email(), "order.customer.email"),
				Objects.requireNonNull(this.order.totalCents(), "order.totalCents"), this.order.trackingCode(),
				this.order.cancellationReason(), Boolean.TRUE.equals(this.order.paid()));
	}

	private static NotificationKind kindOf(String type) {
		return switch (type) {
			case "order.paid" -> NotificationKind.ORDER_PAID;
			case "order.shipped" -> NotificationKind.ORDER_SHIPPED;
			case "order.delivered" -> NotificationKind.ORDER_DELIVERED;
			case "order.cancelled" -> NotificationKind.ORDER_CANCELLED;
			default -> throw new IllegalArgumentException("Unknown type of event");
		};
	}

	/**
	 * What the event tells of the order.
	 *
	 * @param paid only in order.cancelled: whether the order was already paid
	 */
	record Order(UUID id, Long number, Customer customer, Long totalCents, String trackingCode,
			CancellationReason cancellationReason, Boolean paid) {
	}

	record Customer(String name, String email) {

		@Override
		public String toString() {
			return "Customer[]";
		}

	}

}
