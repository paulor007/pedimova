package br.com.pedimova.inventory.domain.model;

/**
 * What is available against the minimum of the product (T11). Calculated, never stored.
 */
public enum StockAlert {

	NORMAL, BELOW_MINIMUM, OUT_OF_STOCK;

	static StockAlert of(int available, int minimumStock) {
		if (available == 0) {
			return OUT_OF_STOCK;
		}
		return (available < minimumStock) ? BELOW_MINIMUM : NORMAL;
	}

}
