package br.com.pedimova.order.domain.service;

import java.util.Set;
import java.util.UUID;

import br.com.pedimova.order.domain.model.OrderRecords;

/**
 * The customers and the products, which belong to the masterdata service.
 */
public interface Masterdata {

	/**
	 * Marks the customer and the products of a new order as used, all or none, and brings
	 * what the order copies of them (RN03, RN17). When this returns, none of them can be
	 * deleted any more, and the order may be written.
	 * @throws br.com.pedimova.order.domain.exception.CustomerUnavailableException when
	 * the customer does not exist or is inactive
	 * @throws br.com.pedimova.order.domain.exception.ProductsUnavailableException when
	 * some product does not exist or is inactive
	 * @throws br.com.pedimova.order.domain.exception.RecordsNotTakenException when there
	 * was no answer, or not one to count on
	 */
	OrderRecords take(UUID customerId, Set<UUID> productIds);

}
