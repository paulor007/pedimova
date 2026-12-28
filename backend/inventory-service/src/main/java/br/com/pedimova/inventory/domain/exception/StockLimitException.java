package br.com.pedimova.inventory.domain.exception;

/**
 * The adjustment would leave more units than the stock of a product holds.
 */
public class StockLimitException extends BusinessException {

	public StockLimitException(int limit) {
		super("The stock of a product goes up to " + limit + " units");
	}

}
