package br.com.pedimova.inventory.domain.model;

/**
 * What moved the units (RF10, RF11).
 */
public enum MovementKind {

	/** A person counted, received or lost units. */
	ADJUSTMENT,
	/** A new order holds units, which stay in the warehouse (RN08). */
	RESERVATION,
	/** A cancelled order gives back the units it held (RN25). */
	RELEASE,
	/** The units left the warehouse with the order that held them (RN08). */
	DEDUCTION

}
