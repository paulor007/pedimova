package br.com.pedimova.masterdata.domain.model;

import java.util.List;

/**
 * What an order copies from this service when it is created: its customer and its
 * products, all of them active and already marked as used.
 */
public record OrderRecords(Customer customer, List<Product> products) {

	public OrderRecords {
		products = List.copyOf(products);
	}

}
