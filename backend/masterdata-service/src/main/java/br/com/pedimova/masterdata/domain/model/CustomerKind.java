package br.com.pedimova.masterdata.domain.model;

import java.util.function.Predicate;

/**
 * Whether a customer is a person (pessoa física) or a company (pessoa jurídica). The kind
 * decides which document the customer has, CPF or CNPJ, and so which check digits it must
 * have (RN17).
 */
public enum CustomerKind {

	PERSON(DocumentNumbers::isValidCpf), COMPANY(DocumentNumbers::isValidCnpj);

	private final Predicate<String> documentRule;

	CustomerKind(Predicate<String> documentRule) {
		this.documentRule = documentRule;
	}

	/**
	 * The document, written as it is stored, is one of this kind, with the right check
	 * digits: a CPF for a person, a CNPJ for a company.
	 */
	public boolean acceptsDocument(String document) {
		return this.documentRule.test(document);
	}

}
