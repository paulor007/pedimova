package br.com.pedimova.inventory.infrastructure.messaging;

import java.util.Objects;
import java.util.UUID;

import br.com.pedimova.inventory.domain.model.ProductCopy;

/**
 * An event of the masterdata service about a product, as it comes from RabbitMQ. A field
 * this service does not use may be there; one it needs may not be missing.
 */
record ProductEvent(UUID id, String type, Product product) {

	ProductEvent {
		Objects.requireNonNull(id, "id");
		Objects.requireNonNull(type, "type");
		Objects.requireNonNull(product, "product");
	}

	record Product(UUID id, String sku, String name, Integer minimumStock, Boolean active, Long version) {

		Product {
			Objects.requireNonNull(id, "product.id");
			Objects.requireNonNull(sku, "product.sku");
			Objects.requireNonNull(name, "product.name");
			Objects.requireNonNull(minimumStock, "product.minimumStock");
			Objects.requireNonNull(active, "product.active");
			Objects.requireNonNull(version, "product.version");
		}

		ProductCopy toCopy() {
			return new ProductCopy(this.id, this.sku, this.name, this.minimumStock, this.active, this.version);
		}

	}

}
