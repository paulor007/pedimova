package br.com.pedimova.order.api.model.input;

import java.util.List;
import java.util.UUID;

import br.com.pedimova.order.domain.model.OrderDraft;
import br.com.pedimova.order.domain.model.OrderDraft.Line;
import br.com.pedimova.order.domain.model.PaymentMethod;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/**
 * What a client sends to create an order (RF12). It names the customer and the products;
 * the names and the prices are not taken from here (RN03). A card comes as the token the
 * payment provider gave for it, and never as its number (ADR 0025).
 */
@CardTokenWithCard
public record OrderInput(@NotNull UUID customerId,
		@NotNull @Size(min = 1, max = 50) @EachProductOnce List<@NotNull @Valid OrderItemInput> items,
		@NotNull PaymentMethod paymentMethod, @Pattern(regexp = "\\S+") @Size(min = 1, max = 100) String cardToken) {

	public OrderDraft toDraft() {
		return new OrderDraft(this.customerId,
				this.items.stream().map((item) -> new Line(item.productId(), item.quantity())).toList(),
				this.paymentMethod, this.cardToken);
	}

	/** A product and how many units of it (RN01). */
	public record OrderItemInput(@NotNull UUID productId, @NotNull @Min(1) @Max(1_000_000) Integer quantity) {
	}

}
