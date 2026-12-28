package br.com.pedimova.masterdata.api.model;

import java.util.List;
import java.util.UUID;

/**
 * What the service of the orders copies into a new order (RN03): no document, telephone
 * or address, which an order does not keep.
 */
public record OrderRecordsModel(CustomerCopy customer, List<ProductCopy> products) {

	public record CustomerCopy(UUID id, String name, String email) {
	}

	public record ProductCopy(UUID id, String sku, String name, long priceCents) {
	}

}
