package br.com.pedimova.order.api.model.input;

import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/**
 * How an order leaves (RF15): with the tracking code of the carrier, or without one.
 */
public record ShipmentInput(@Size(max = 40) @Pattern(regexp = "[A-Za-z0-9-]+") String trackingCode) {

	// The spaces around the code do not count, and an empty field is no code.
	public ShipmentInput {
		trackingCode = (trackingCode != null && !trackingCode.isBlank()) ? trackingCode.strip() : null;
	}

}
