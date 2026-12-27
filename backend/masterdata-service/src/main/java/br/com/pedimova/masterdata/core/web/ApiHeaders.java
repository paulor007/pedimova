package br.com.pedimova.masterdata.core.web;

/**
 * The headers this API adds to those of HTTP.
 */
public final class ApiHeaders {

	/**
	 * What the person typed to confirm a deletion: the SKU of the product, or the CPF or
	 * CNPJ of the customer. In a header, and not in the address, which servers and
	 * proxies write to their logs.
	 */
	public static final String DELETION_CONFIRMATION = "Deletion-Confirmation";

	private ApiHeaders() {
	}

}
