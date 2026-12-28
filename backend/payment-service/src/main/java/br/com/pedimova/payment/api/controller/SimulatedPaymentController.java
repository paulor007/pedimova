package br.com.pedimova.payment.api.controller;

import java.util.UUID;

import br.com.pedimova.payment.domain.model.Payment;
import br.com.pedimova.payment.domain.service.PaymentService;
import br.com.pedimova.payment.domain.service.Provider;
import io.opentelemetry.api.trace.Span;

import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * Pays a PIX in the simulated provider, for a demonstration. The payment is not changed
 * here: the provider confirms it as it would any other, and that is why the answer is
 * 202. The route only exists with the simulated provider.
 */
@RestController
@ConditionalOnBooleanProperty("pedimova.provider.simulated")
class SimulatedPaymentController {

	private final PaymentService paymentService;

	private final Provider provider;

	SimulatedPaymentController(PaymentService paymentService, Provider provider) {
		this.paymentService = paymentService;
		this.provider = provider;
	}

	@PostMapping("/payments/{id}/simulated-payment")
	@ResponseStatus(HttpStatus.ACCEPTED)
	void pay(@PathVariable UUID id) {
		Payment payment = this.paymentService.findOrFail(id);
		Span.current().setAttribute("pedimova.order.number", payment.getOrderNumber());
		this.provider.simulatePayment(payment.getId());
	}

}
