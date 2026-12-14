package br.com.pedimova.masterdata.domain.exception;

import java.util.UUID;

public class ProductNotFoundException extends NotFoundException {

	public ProductNotFoundException(UUID id) {
		super("There is no product with id " + id);
	}

}
