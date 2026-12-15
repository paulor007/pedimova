package br.com.pedimova.masterdata.domain.model;

/**
 * What a person fills in for a customer: everything but its identity, its situation and
 * what the database keeps (dates and version).
 */
public record CustomerData(CustomerKind kind, String name, String document, String email, String phone,
		Address address) {

}
