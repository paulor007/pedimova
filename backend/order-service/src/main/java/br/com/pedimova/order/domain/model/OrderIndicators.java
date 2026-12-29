package br.com.pedimova.order.domain.model;

import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.OptionalLong;

/**
 * How a group of orders is going (RF26), such as those created today or those of a
 * customer (ADR 0030). Every number comes from the same orders, each in the situation it
 * has now, so they always add up. What a cancelled order had paid went back to the
 * customer and counts as nothing.
 */
public final class OrderIndicators {

	private final Map<OrderStatus, StatusTotal> totals = new EnumMap<>(OrderStatus.class);

	public OrderIndicators(List<StatusTotal> totals) {
		for (OrderStatus status : OrderStatus.values()) {
			this.totals.put(status, new StatusTotal(status, 0, 0));
		}
		totals.forEach((total) -> this.totals.put(total.status(), total));
	}

	/** One of each situation, in the order an order goes through them. */
	public List<StatusTotal> byStatus() {
		return List.copyOf(this.totals.values());
	}

	public long createdOrders() {
		return this.totals.values().stream().mapToLong(StatusTotal::orders).sum();
	}

	public long paidOrders() {
		return paid().stream().mapToLong(StatusTotal::orders).sum();
	}

	public long paidCents() {
		return paid().stream().mapToLong(StatusTotal::totalCents).sum();
	}

	/** What a paid order is worth, to the nearest cent; empty when none is paid. */
	public OptionalLong averageTicketCents() {
		long orders = paidOrders();
		return (orders > 0) ? OptionalLong.of((paidCents() + orders / 2) / orders) : OptionalLong.empty();
	}

	private List<StatusTotal> paid() {
		return this.totals.values().stream().filter((total) -> total.status().isPaid()).toList();
	}

}
