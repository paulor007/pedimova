package br.com.pedimova.ops.domain.model;

import java.util.Arrays;
import java.util.List;
import java.util.Optional;
import java.util.Set;

/**
 * The queues where a service receives events, as rabbitmq/definitions.json has them
 * (EventQueueTests compares the two). No event goes to the same service twice: the queue
 * says which service it is.
 */
public enum EventQueue {

	INVENTORY_PRODUCTS("inventory.products", PlatformService.INVENTORY, EventType.PRODUCT_CREATED,
			EventType.PRODUCT_UPDATED, EventType.PRODUCT_DELETED),

	INVENTORY_ORDERS("inventory.orders", PlatformService.INVENTORY, EventType.ORDER_CREATED, EventType.ORDER_SHIPPED,
			EventType.ORDER_CANCELLED),

	ORDERS_STOCK("orders.stock", PlatformService.ORDERS, EventType.STOCK_RESERVED, EventType.STOCK_REJECTED),

	ORDERS_PAYMENTS("orders.payments", PlatformService.ORDERS, EventType.PAYMENT_APPROVED, EventType.PAYMENT_DECLINED,
			EventType.PAYMENT_EXPIRED, EventType.REFUND_COMPLETED),

	PAYMENTS_ORDERS("payments.orders", PlatformService.PAYMENTS, EventType.PAYMENT_REQUESTED,
			EventType.ORDER_CANCELLED),

	NOTIFICATIONS_ORDERS("notifications.orders", PlatformService.NOTIFICATIONS, EventType.ORDER_PAID,
			EventType.ORDER_SHIPPED, EventType.ORDER_DELIVERED, EventType.ORDER_CANCELLED),

	/** The one of the trail itself: no event waits for an answer of it. */
	OPS_EVENTS("ops.events", PlatformService.OPS);

	private final String queueName;

	private final PlatformService service;

	private final Set<EventType> events;

	EventQueue(String queueName, PlatformService service, EventType... events) {
		this.queueName = queueName;
		this.service = service;
		this.events = Set.of(events);
	}

	/** The name in RabbitMQ, as in inventory.orders. */
	public String queueName() {
		return this.queueName;
	}

	/** Where its messages go when they fail for good. */
	public String deadLetterQueueName() {
		return this.queueName + ".dlq";
	}

	/** The service that reads it. */
	public PlatformService service() {
		return this.service;
	}

	/** The events that arrive in it. */
	public Set<EventType> events() {
		return this.events;
	}

	/** The queues an event goes to. */
	public static List<EventQueue> of(EventType type) {
		return Arrays.stream(values()).filter((queue) -> queue.events.contains(type)).toList();
	}

	/** The queue with this name in RabbitMQ, or empty when there is none. */
	public static Optional<EventQueue> named(String queueName) {
		return Arrays.stream(values()).filter((queue) -> queue.queueName.equals(queueName)).findFirst();
	}

}
