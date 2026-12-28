package br.com.pedimova.payment.domain.service;

import java.util.UUID;

import br.com.pedimova.payment.core.data.Paging;
import br.com.pedimova.payment.domain.exception.PaymentNotFoundException;
import br.com.pedimova.payment.domain.filter.PaymentFilter;
import br.com.pedimova.payment.domain.filter.PaymentSortColumn;
import br.com.pedimova.payment.domain.model.Payment;
import br.com.pedimova.payment.domain.repository.PaymentRepository;
import br.com.pedimova.payment.domain.repository.PaymentSpecs;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * What the screens read of the payments. Whatever a response needs is loaded before the
 * method ends, because nothing reaches the database after that (open-in-view is off).
 */
@Service
@Transactional(readOnly = true)
public class PaymentService {

	private final PaymentRepository paymentRepository;

	PaymentService(PaymentRepository paymentRepository) {
		this.paymentRepository = paymentRepository;
	}

	// Count first, so that a page outside the list reads the nearest one.
	public Page<Payment> list(PaymentFilter filter, PaymentSortColumn sortColumn, Sort.Direction direction, int page) {
		Specification<Payment> specification = PaymentSpecs.usingFilter(filter);
		long total = this.paymentRepository.count(specification);
		return this.paymentRepository.findAll(specification, Paging.request(page, total, sortColumn.sort(direction)));
	}

	/** The payment with its attempts and its confirmations. */
	public Payment findOrFail(UUID id) {
		return this.paymentRepository.findById(id).orElseThrow(() -> new PaymentNotFoundException(id)).whole();
	}

	/** The payment of an order, by the number people use. */
	public Payment findOfOrderOrFail(long orderNumber) {
		return this.paymentRepository.findByOrderNumber(orderNumber)
			.orElseThrow(() -> new PaymentNotFoundException(orderNumber))
			.whole();
	}

}
