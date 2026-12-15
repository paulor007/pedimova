package br.com.pedimova.masterdata.domain.exception;

import java.util.UUID;

public class CustomerNotFoundException extends NotFoundException {

	public CustomerNotFoundException(UUID id) {
		super("There is no customer with id " + id);
	}

}
