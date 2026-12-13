package br.com.pedimova.masterdata.api.model;

import java.util.UUID;

import br.com.pedimova.masterdata.domain.model.ProductCategory;

/**
 * A line of the product list (T09). The quantity available, which the list also shows,
 * belongs to the stock and does not come from this service.
 */
public record ProductSummaryModel(UUID id, String sku, String name, ProductCategory category, long priceCents,
		boolean active) {

}
