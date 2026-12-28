package br.com.pedimova.order.domain.model;

import java.util.Map;
import java.util.UUID;

/**
 * The customer and the products of a new order, as the masterdata service had them when
 * it marked them as used (RN03, RN17).
 *
 * @param products by the id of each one
 */
public record OrderRecords(CustomerCopy customer, Map<UUID, ProductCopy> products) {

	public OrderRecords {
		products = Map.copyOf(products);
	}

	public record CustomerCopy(UUID id, String name, String email) {
	}

	public record ProductCopy(UUID id, String sku, String name, long priceCents) {
	}

}
