package br.com.pedimova.masterdata.api.assembler;

import br.com.pedimova.masterdata.api.model.input.ProductInput;
import br.com.pedimova.masterdata.domain.model.ProductData;

import org.springframework.stereotype.Component;

/**
 * Turns what a client sent into the data the domain takes: the way back of an assembler.
 * The input arrives validated, so its numbers are never null here.
 */
@Component
public class ProductInputDisassembler {

	public ProductData toDomainObject(ProductInput input) {
		return new ProductData(input.sku(), input.name(), input.description(), input.category(), input.priceCents(),
				input.minimumStock());
	}

}
