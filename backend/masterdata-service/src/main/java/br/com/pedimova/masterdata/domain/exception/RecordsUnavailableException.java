package br.com.pedimova.masterdata.domain.exception;

import java.util.List;
import java.util.UUID;

/**
 * A new order names a customer or a product that does not exist or is inactive (RN01,
 * RN02). Nothing was marked as used.
 */
public class RecordsUnavailableException extends BusinessException {

	private final boolean customerAvailable;

	private final List<UUID> unavailableProducts;

	public RecordsUnavailableException(boolean customerAvailable, List<UUID> unavailableProducts) {
		super("The customer or some product does not exist or is inactive");
		this.customerAvailable = customerAvailable;
		this.unavailableProducts = List.copyOf(unavailableProducts);
	}

	public boolean isCustomerAvailable() {
		return this.customerAvailable;
	}

	public List<UUID> getUnavailableProducts() {
		return this.unavailableProducts;
	}

}
