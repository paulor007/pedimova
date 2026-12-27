package br.com.pedimova.masterdata.api.model;

import java.time.Instant;
import java.util.UUID;

import br.com.pedimova.masterdata.domain.model.ProductCategory;

/**
 * A product as the edit screen (T10) sees it: the Product type of the frontend, field by
 * field.
 */
public record ProductModel(UUID id, String sku, String name, String description, ProductCategory category,
		long priceCents, int minimumStock, boolean active, boolean inUse, Instant createdAt, Instant updatedAt,
		long version) {

}
