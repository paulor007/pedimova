package br.com.pedimova.provider;

import java.util.UUID;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;

import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * What no real provider has: someone who plays the person with the PIX code in hand.
 */
@RestController
@RequestMapping("/simulation/charges/{reference}")
class SimulationController {

	private final Charges charges;

	SimulationController(Charges charges) {
		this.charges = charges;
	}

	@PostMapping("/payment")
	Charge pay(@PathVariable UUID reference, @RequestBody @Valid Payment payment) {
		return this.charges.pay(reference, payment.approved(), Boolean.TRUE.equals(payment.late()));
	}

	@PostMapping("/confirmation")
	Charge confirmAgain(@PathVariable UUID reference) {
		return this.charges.confirmAgain(reference);
	}

	/**
	 * What the person does.
	 *
	 * @param late whether it gets through even after the charge was closed (RN22); no,
	 * when it is not said
	 */
	record Payment(@NotNull Boolean approved, Boolean late) {

	}

}
