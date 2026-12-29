package br.com.pedimova.provider;

import java.util.UUID;

import jakarta.validation.Valid;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * What who charges may ask. The reference is theirs, and all of these are PUT because
 * asking twice is the same as once.
 */
@RestController
@RequestMapping("/charges/{reference}")
class ChargeController {

	private final Charges charges;

	ChargeController(Charges charges) {
		this.charges = charges;
	}

	@PutMapping
	Charge make(@PathVariable UUID reference, @RequestBody @Valid ChargeRequest request,
			@RequestAttribute(name = LabFaultInterceptor.REFUSE_CARDS, required = false) Boolean refuseCards) {
		return this.charges.make(reference, request, Boolean.TRUE.equals(refuseCards));
	}

	@GetMapping
	Charge get(@PathVariable UUID reference) {
		return this.charges.find(reference);
	}

	@PutMapping("/cancellation")
	Charge cancel(@PathVariable UUID reference) {
		return this.charges.cancel(reference);
	}

	@PutMapping("/refund")
	Charge refund(@PathVariable UUID reference) {
		return this.charges.refund(reference);
	}

}
