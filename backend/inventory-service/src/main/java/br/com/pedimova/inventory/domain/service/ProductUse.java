package br.com.pedimova.inventory.domain.service;

import java.util.UUID;

/**
 * The use of a product, which the masterdata service registers (RN17).
 */
public interface ProductUse {

	/**
	 * Registers that the stock is about to have a movement of the product. When this
	 * returns, the product can no longer be deleted, and the movement may be written.
	 * @throws br.com.pedimova.inventory.domain.exception.StockItemNotFoundException when
	 * the product no longer exists
	 * @throws br.com.pedimova.inventory.domain.exception.UseNotRegisteredException when
	 * there was no answer, or not one to count on
	 */
	void register(UUID productId);

}
