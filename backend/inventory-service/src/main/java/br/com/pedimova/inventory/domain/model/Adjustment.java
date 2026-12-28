package br.com.pedimova.inventory.domain.model;

import java.util.UUID;

/**
 * A manual adjustment as a person asks for it (RF09).
 *
 * @param quantity units moved, more than zero
 * @param reason why, always there (RN09); the spaces around it do not count
 */
public record Adjustment(UUID productId, AdjustmentType type, Direction direction, int quantity, String reason) {

	public Adjustment {
		if (!type.mayGo(direction) || quantity < 1 || reason.isBlank()) {
			throw new IllegalArgumentException("The adjustment is out of the rules");
		}
		reason = reason.strip();
	}

	/** The change in the units of the warehouse: more for IN, less for OUT. */
	int change() {
		return (this.direction == Direction.IN) ? this.quantity : -this.quantity;
	}

}
