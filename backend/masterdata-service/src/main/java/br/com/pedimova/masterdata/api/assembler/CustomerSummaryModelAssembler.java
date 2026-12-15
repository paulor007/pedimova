package br.com.pedimova.masterdata.api.assembler;

import br.com.pedimova.masterdata.api.model.CustomerSummaryModel;
import br.com.pedimova.masterdata.domain.model.Customer;

import org.springframework.stereotype.Component;

/**
 * Turns a customer into a line of the customer list.
 */
@Component
public class CustomerSummaryModelAssembler {

	public CustomerSummaryModel toModel(Customer customer) {
		return new CustomerSummaryModel(customer.getId(), customer.getKind(), customer.getName(),
				customer.getDocument(), customer.getEmail(), customer.getPhone(), customer.isActive());
	}

}
