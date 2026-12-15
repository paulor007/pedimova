package br.com.pedimova.masterdata.api.model;

import br.com.pedimova.masterdata.domain.model.BrazilianState;

/**
 * The delivery address of a customer: the Address type of the frontend, field by field.
 * The complement is null when there is none.
 */
public record AddressModel(String postalCode, String street, String number, String complement, String district,
		String city, BrazilianState state) {

}
