package br.com.pedimova.masterdata.product.api;

import java.time.Instant;
import java.util.UUID;

import br.com.pedimova.masterdata.product.domain.Product;
import br.com.pedimova.masterdata.product.domain.ProductCategory;

/**
 * A product as the edit screen (T10) sees it: the Product type of the frontend, field by
 * field.
 */
public record ProductDetails(UUID id, String sku, String name, String description, ProductCategory category,
		long priceCents, int minimumStock, boolean active, Instant createdAt, Instant updatedAt, long version) {

	static ProductDetails from(Product product) {
		return new ProductDetails(product.getId(), product.getSku(), product.getName(), product.getDescription(),
				product.getCategory(), product.getPriceCents(), product.getMinimumStock(), product.isActive(),
				product.getCreatedAt(), product.getUpdatedAt(), product.getVersion());
	}

}
