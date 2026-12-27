package br.com.pedimova.masterdata.api.model;

import java.time.Instant;
import java.util.UUID;

import br.com.pedimova.masterdata.domain.model.CustomerKind;

/**
 * A customer as the edit screen (T08) sees it: the Customer type of the frontend, field
 * by field. The history of orders that the screen also shows comes from the orders, not
 * from this service.
 */
public record CustomerModel(UUID id, CustomerKind kind, String name, String document, String email, String phone,
		AddressModel address, boolean active, boolean inUse, Instant createdAt, Instant updatedAt, long version) {

}
