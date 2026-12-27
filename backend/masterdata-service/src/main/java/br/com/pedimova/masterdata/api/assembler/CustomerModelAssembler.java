package br.com.pedimova.masterdata.api.assembler;

import br.com.pedimova.masterdata.api.model.AddressModel;
import br.com.pedimova.masterdata.api.model.CustomerModel;
import br.com.pedimova.masterdata.domain.model.Address;
import br.com.pedimova.masterdata.domain.model.Customer;

import org.springframework.stereotype.Component;

/**
 * Turns a customer into the model of the edit screen, field by field, as
 * ProductModelAssembler does.
 */
@Component
public class CustomerModelAssembler {

	public CustomerModel toModel(Customer customer) {
		return new CustomerModel(customer.getId(), customer.getKind(), customer.getName(), customer.getDocument(),
				customer.getEmail(), customer.getPhone(), toModel(customer.getAddress()), customer.isActive(),
				customer.isInUse(), customer.getCreatedAt(), customer.getUpdatedAt(), customer.getVersion());
	}

	private static AddressModel toModel(Address address) {
		return new AddressModel(address.postalCode(), address.street(), address.number(), address.complement(),
				address.district(), address.city(), address.state());
	}

}
