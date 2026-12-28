package br.com.pedimova.provider;

import br.com.pedimova.provider.Charge.Method;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;

/**
 * What a charge is made from.
 *
 * @param cardToken what a card was exchanged for; only in a card
 * @param validitySeconds for how long a PIX may be paid; only in a PIX
 */
record ChargeRequest(@NotNull Method method, @NotNull @PositiveOrZero Long amountCents, String cardToken,
		@Min(1) Integer validitySeconds) {

	private static final int A_DAY = 24 * 60 * 60;

	int validity() {
		return (this.validitySeconds != null) ? this.validitySeconds : A_DAY;
	}

}
