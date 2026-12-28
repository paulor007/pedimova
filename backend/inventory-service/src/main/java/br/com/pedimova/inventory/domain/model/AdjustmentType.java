package br.com.pedimova.inventory.domain.model;

import java.util.EnumSet;
import java.util.Set;

/**
 * The kinds of manual adjustment (RF09), each with the directions it may take.
 */
public enum AdjustmentType {

	/** Units that arrived. */
	ENTRY(EnumSet.of(Direction.IN)),

	/** Units lost, broken or out of date. */
	LOSS(EnumSet.of(Direction.OUT)),

	/** What a count of the warehouse found, more or less than the system says. */
	COUNT_CORRECTION(EnumSet.allOf(Direction.class));

	private final Set<Direction> directions;

	AdjustmentType(Set<Direction> directions) {
		this.directions = directions;
	}

	public boolean mayGo(Direction direction) {
		return this.directions.contains(direction);
	}

}
