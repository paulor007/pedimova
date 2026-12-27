package br.com.pedimova.masterdata.api.assembler;

import br.com.pedimova.masterdata.api.model.ProductModel;
import br.com.pedimova.masterdata.domain.model.Product;

import org.springframework.stereotype.Component;

/**
 * Turns a product into the model of the edit screen. The conversion is written field by
 * field, so the compiler checks it: a getter renamed in the entity, or a field added to
 * the model, stops the build instead of reaching the screen empty.
 */
@Component
public class ProductModelAssembler {

	public ProductModel toModel(Product product) {
		return new ProductModel(product.getId(), product.getSku(), product.getName(), product.getDescription(),
				product.getCategory(), product.getPriceCents(), product.getMinimumStock(), product.isActive(),
				product.isInUse(), product.getCreatedAt(), product.getUpdatedAt(), product.getVersion());
	}

}
