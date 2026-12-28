package br.com.pedimova.inventory.api.model;

import java.util.UUID;

import br.com.pedimova.inventory.domain.model.StockAlert;

/**
 * A line of the balances of the stock (T11): the StockRow type of the frontend, field by
 * field.
 */
public record BalanceModel(UUID productId, String sku, String name, boolean active, int physical, int reserved,
		int available, int minimum, StockAlert alert) {

}
