package br.com.pedimova.masterdata.domain.model;

/**
 * What a person fills in for a product: everything but its identity, its situation and
 * what the database keeps (dates and version).
 */
public record ProductData(String sku, String name, String description, ProductCategory category, long priceCents,
		int minimumStock) {

}
