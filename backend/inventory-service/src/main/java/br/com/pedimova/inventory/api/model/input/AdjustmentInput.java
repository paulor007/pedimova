package br.com.pedimova.inventory.api.model.input;

import java.util.UUID;

import br.com.pedimova.inventory.domain.model.Adjustment;
import br.com.pedimova.inventory.domain.model.AdjustmentType;
import br.com.pedimova.inventory.domain.model.Direction;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/**
 * What a client sends to adjust the stock of a product (RF09). The limits are those of
 * the table, checked here first so that each field gets its own message.
 */
@ValidDirection
public record AdjustmentInput(@NotNull UUID productId, @NotNull AdjustmentType type, @NotNull Direction direction,
		@NotNull @Min(1) @Max(1_000_000) Integer quantity, @NotBlank @Size(min = 1, max = 200) String reason) {

	// The spaces around the reason do not count, neither as a reason nor in its
	// length.
	public AdjustmentInput {
		reason = (reason != null) ? reason.strip() : null;
	}

	public Adjustment toAdjustment() {
		return new Adjustment(this.productId, this.type, this.direction, this.quantity, this.reason);
	}

}
