package br.com.pedimova.masterdata.api.assembler;

import br.com.pedimova.masterdata.api.model.OrderRecordsModel;
import br.com.pedimova.masterdata.api.model.OrderRecordsModel.CustomerCopy;
import br.com.pedimova.masterdata.api.model.OrderRecordsModel.ProductCopy;
import br.com.pedimova.masterdata.domain.model.Customer;
import br.com.pedimova.masterdata.domain.model.OrderRecords;
import br.com.pedimova.masterdata.domain.model.Product;

import org.springframework.stereotype.Component;

/**
 * Turns the records of a new order into what the service of the orders receives.
 */
@Component
public class OrderRecordsModelAssembler {

	public OrderRecordsModel toModel(OrderRecords records) {
		return new OrderRecordsModel(toCopy(records.customer()),
				records.products().stream().map(OrderRecordsModelAssembler::toCopy).toList());
	}

	private static CustomerCopy toCopy(Customer customer) {
		return new CustomerCopy(customer.getId(), customer.getName(), customer.getEmail());
	}

	private static ProductCopy toCopy(Product product) {
		return new ProductCopy(product.getId(), product.getSku(), product.getName(), product.getPriceCents());
	}

}
