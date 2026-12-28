package br.com.pedimova.inventory.domain.filter;

import java.util.List;
import java.util.UUID;

/**
 * What the list of balances filters by.
 *
 * @param search part of the name or of the SKU; null does not filter
 * @param belowMinimum true for only the products that need stock
 * @param productIds only these products; empty means all
 */
public record BalanceFilter(String search, boolean belowMinimum, List<UUID> productIds) {

	public BalanceFilter {
		productIds = (productIds != null) ? List.copyOf(productIds) : List.of();
	}

}
