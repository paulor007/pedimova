package br.com.pedimova.payment.domain.service;

import java.time.Clock;
import java.util.UUID;

import br.com.pedimova.payment.domain.exception.PaymentNotFoundException;
import br.com.pedimova.payment.domain.model.Payment;
import br.com.pedimova.payment.domain.model.PaymentConfirmation.Result;
import br.com.pedimova.payment.domain.repository.PaymentRepository;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Takes in what the provider confirms (RF20).
 */
@Service
@Transactional
public class ConfirmationService {

	private final PaymentRepository paymentRepository;

	private final Clock clock;

	ConfirmationService(PaymentRepository paymentRepository, Clock clock) {
		this.paymentRepository = paymentRepository;
		this.clock = clock;
	}

	/**
	 * Writes down the confirmation and does what it asks for, once for each transaction
	 * (RN13).
	 * @return the number of the order it is about
	 */
	public long confirm(UUID paymentId, String transactionId, Result result) {
		Payment payment = this.paymentRepository.findByIdToChange(paymentId)
			.orElseThrow(() -> new PaymentNotFoundException(paymentId));
		payment.confirmed(transactionId, result, this.clock.instant());
		return payment.getOrderNumber();
	}

}
