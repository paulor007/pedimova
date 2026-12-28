package br.com.pedimova.order.api.model.input;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * Why a person cancels an order (RF17). It goes to the history, with who wrote it.
 */
public record CancellationInput(@NotBlank @Size(min = 1, max = 200) String reason) {

	// The spaces around the reason do not count, neither as a reason nor in its
	// length.
	public CancellationInput {
		reason = (reason != null) ? reason.strip() : null;
	}

}
