package br.com.pedimova.inventory.api.model;

import java.time.Instant;
import java.util.UUID;

import br.com.pedimova.inventory.domain.model.AdjustmentType;
import br.com.pedimova.inventory.domain.model.Direction;
import br.com.pedimova.inventory.domain.model.MovementKind;

/**
 * A line of the movements of the stock (T11, RF10). An adjustment has a type, a
 * direction, a reason and who made it; the other kinds have the order they come from.
 */
public record MovementModel(UUID id, Instant at, MovementProductModel product, MovementKind kind, AdjustmentType type,
		Direction direction, int quantity, int availableAfter, String reason, String accountName, UUID orderId,
		Long orderNumber) {

	/** The product as the stock knows it now, and not as it was then. */
	public record MovementProductModel(UUID id, String sku, String name) {

	}

}
