package br.com.pedimova.masterdata.product.api;

import java.util.UUID;

import br.com.pedimova.masterdata.product.domain.Product;
import br.com.pedimova.masterdata.product.domain.ProductCategory;

/**
 * A line of the product list (T09). The quantity available, which the list also shows,
 * belongs to the stock and does not come from this service.
 */
public record ProductSummary(UUID id, String sku, String name, ProductCategory category, long priceCents,
		boolean active) {

	static ProductSummary from(Product product) {
		return new ProductSummary(product.getId(), product.getSku(), product.getName(), product.getCategory(),
				product.getPriceCents(), product.isActive());
	}

}
