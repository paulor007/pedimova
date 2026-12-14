package br.com.pedimova.masterdata.api.assembler;

import br.com.pedimova.masterdata.api.model.ProductSummaryModel;
import br.com.pedimova.masterdata.domain.model.Product;

import org.springframework.stereotype.Component;

/**
 * Turns a product into a line of the product list.
 */
@Component
public class ProductSummaryModelAssembler {

	public ProductSummaryModel toModel(Product product) {
		return new ProductSummaryModel(product.getId(), product.getSku(), product.getName(), product.getCategory(),
				product.getPriceCents(), product.isActive());
	}

}
