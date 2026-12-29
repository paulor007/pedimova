package br.com.pedimova.payment.api.controller;

import java.util.UUID;

import br.com.pedimova.payment.core.tracing.LabSession;
import br.com.pedimova.payment.domain.model.SimulatedAct;
import br.com.pedimova.payment.domain.service.SimulationService;
import io.opentelemetry.api.trace.Span;

import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * Plays the customer of a PIX in the simulated provider, for a demonstration (RF31). The
 * payment is not changed here: the provider confirms it as it would any other, and that
 * is why the answers are 202. The routes only exist with the simulated provider.
 */
@RestController
@ConditionalOnBooleanProperty("pedimova.provider.simulated")
class SimulatedPaymentController {

	private final SimulationService simulationService;

	SimulatedPaymentController(SimulationService simulationService) {
		this.simulationService = simulationService;
	}

	@PostMapping("/payments/{id}/simulated-payment")
	@ResponseStatus(HttpStatus.ACCEPTED)
	void pay(@PathVariable UUID id) {
		play(id, SimulatedAct.PAY);
	}

	// Only in the lab, and so is the next one.
	@PostMapping("/payments/{id}/simulated-refusal")
	@ResponseStatus(HttpStatus.ACCEPTED)
	void refuse(@PathVariable UUID id) {
		play(id, SimulatedAct.REFUSE);
	}

	@PostMapping("/payments/{id}/simulated-confirmation")
	@ResponseStatus(HttpStatus.ACCEPTED)
	void confirmAgain(@PathVariable UUID id) {
		play(id, SimulatedAct.CONFIRM_AGAIN);
	}

	private void play(UUID id, SimulatedAct act) {
		long orderNumber = this.simulationService.play(id, act, LabSession.current());
		Span.current().setAttribute("pedimova.order.number", orderNumber);
	}

}
