package br.com.pedimova.inventory.domain.exception;

import java.util.UUID;

/**
 * The stock does not know the product: it does not exist, was deleted, or was created a
 * moment ago and its news has not arrived yet.
 */
public class StockItemNotFoundException extends NotFoundException {

	public StockItemNotFoundException(UUID productId) {
		super("The stock has no product with id " + productId);
	}

}
