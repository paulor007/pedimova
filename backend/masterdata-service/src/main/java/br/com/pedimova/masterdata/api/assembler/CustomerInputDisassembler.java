package br.com.pedimova.masterdata.api.assembler;

import br.com.pedimova.masterdata.api.model.input.AddressInput;
import br.com.pedimova.masterdata.api.model.input.CustomerInput;
import br.com.pedimova.masterdata.domain.model.Address;
import br.com.pedimova.masterdata.domain.model.CustomerData;

import org.springframework.stereotype.Component;

/**
 * Turns what a client sent into the data the domain takes, as ProductInputDisassembler
 * does. The input arrives validated.
 */
@Component
public class CustomerInputDisassembler {

	public CustomerData toDomainObject(CustomerInput input) {
		AddressInput address = input.address();
		return new CustomerData(input.kind(), input.name(), input.document(), input.email(), input.phone(),
				new Address(address.postalCode(), address.street(), address.number(), address.complement(),
						address.district(), address.city(), address.state()));
	}

}
