package br.com.pedimova.order.domain.filter;

import java.time.Instant;
import java.util.Set;
import java.util.UUID;

import br.com.pedimova.order.domain.model.OrderStatus;

/**
 * What the list of orders filters by (RF13).
 *
 * @param search part of the number, with or without the #; null does not filter
 * @param statuses orders in any of these situations; empty means all
 * @param customerId the orders of one customer; null means of all
 * @param createdFrom created at this moment or later; null does not filter
 * @param createdBefore created before this moment, so that one period follows another;
 * null does not filter
 * @param lab only the orders of the lab, or only the others; null means both
 * @param labSession the orders of one session of the lab; null does not filter
 */
public record OrderFilter(String search, Set<OrderStatus> statuses, UUID customerId, Instant createdFrom,
		Instant createdBefore, Boolean lab, String labSession) {

	public OrderFilter {
		statuses = (statuses != null) ? Set.copyOf(statuses) : Set.of();
	}

}
