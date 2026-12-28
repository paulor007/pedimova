package br.com.pedimova.order.domain.exception;

import java.util.List;
import java.util.UUID;

/**
 * Some product of a new order does not exist or is inactive (RN02).
 */
public class ProductsUnavailableException extends BusinessException {

	private final List<UUID> productIds;

	public ProductsUnavailableException(List<UUID> productIds) {
		super("Some product does not exist or is inactive");
		this.productIds = List.copyOf(productIds);
	}

	public List<UUID> getProductIds() {
		return this.productIds;
	}

}
