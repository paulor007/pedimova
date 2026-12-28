package br.com.pedimova.notification;

import java.time.Instant;
import java.util.UUID;

import br.com.pedimova.notification.domain.model.CancellationReason;
import br.com.pedimova.notification.domain.model.NotificationKind;
import br.com.pedimova.notification.domain.model.OrderNews;

/*
 * News of an order, for the tests: each call is about another order.
 */
public final class OrderNewsExamples {

	public static final String EMAIL = "ana.lima@example.com";

	private OrderNewsExamples() {
	}

	public static OrderNews paid() {
		return news(NotificationKind.ORDER_PAID, "Ana Lima", null, null, false);
	}

	public static OrderNews shipped(String trackingCode) {
		return news(NotificationKind.ORDER_SHIPPED, "Ana Lima", trackingCode, null, false);
	}

	public static OrderNews delivered() {
		return news(NotificationKind.ORDER_DELIVERED, "Ana Lima", null, null, false);
	}

	public static OrderNews cancelled(CancellationReason reason, boolean paid) {
		return news(NotificationKind.ORDER_CANCELLED, "Ana Lima", null, reason, paid);
	}

	public static OrderNews paidBy(String name) {
		return news(NotificationKind.ORDER_PAID, name, null, null, false);
	}

	private static OrderNews news(NotificationKind kind, String name, String trackingCode, CancellationReason reason,
			boolean paid) {
		return new OrderNews(UUID.randomUUID(), kind, Instant.parse("2026-12-29T01:30:00Z"), UUID.randomUUID(), 1042,
				name, EMAIL, 132880, trackingCode, reason, paid);
	}

}
