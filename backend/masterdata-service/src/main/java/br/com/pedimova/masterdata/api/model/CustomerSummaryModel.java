package br.com.pedimova.masterdata.api.model;

import java.util.UUID;

import br.com.pedimova.masterdata.domain.model.CustomerKind;

/**
 * A line of the customer list (T07). The number of orders, which the list also shows,
 * comes with the orders and not from this service.
 */
public record CustomerSummaryModel(UUID id, CustomerKind kind, String name, String document, String email, String phone,
		boolean active) {

}
