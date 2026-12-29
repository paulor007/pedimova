package br.com.pedimova.payment.domain.service;

import java.util.Objects;
import java.util.UUID;

import br.com.pedimova.payment.domain.exception.AnotherLabSessionException;
import br.com.pedimova.payment.domain.model.Payment;
import br.com.pedimova.payment.domain.model.SimulatedAct;

import org.springframework.stereotype.Service;

/**
 * Plays the customer of a PIX in the simulated provider (RF31). The payment is not
 * changed here: the provider confirms it as it would any other.
 */
@Service
public class SimulationService {

	private final PaymentService paymentService;

	private final Provider provider;

	SimulationService(PaymentService paymentService, Provider provider) {
		this.paymentService = paymentService;
		this.provider = provider;
	}

	/**
	 * Does it for a payment. One of the lab is only of the session that created its
	 * order; any other can be paid, and nothing else: the faults made on purpose stay in
	 * the lab (RN27).
	 * @param labSession the session of who asks, or null
	 * @return the number of the order
	 */
	public long play(UUID paymentId, SimulatedAct act, String labSession) {
		Payment payment = this.paymentService.findOrFail(paymentId);
		boolean ofTheLab = payment.getLabSession() != null;
		if (ofTheLab ? !Objects.equals(payment.getLabSession(), labSession) : act != SimulatedAct.PAY) {
			throw new AnotherLabSessionException(paymentId);
		}
		this.provider.play(paymentId, act, payment.getLabSession());
		return payment.getOrderNumber();
	}

}
