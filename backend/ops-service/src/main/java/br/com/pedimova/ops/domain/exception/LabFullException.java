package br.com.pedimova.ops.domain.exception;

import java.time.Instant;

/**
 * As many sessions as there may be are already open (RN31).
 */
public class LabFullException extends RuntimeException {

	private final Instant nextPlaceAt;

	public LabFullException(Instant nextPlaceAt) {
		super("Every place of the lab is taken; one may open at " + nextPlaceAt);
		this.nextPlaceAt = nextPlaceAt;
	}

	public Instant getNextPlaceAt() {
		return this.nextPlaceAt;
	}

}
