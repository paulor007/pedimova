package br.com.pedimova.payment.domain.service;

import java.time.Clock;
import java.util.Optional;
import java.util.UUID;

import br.com.pedimova.payment.domain.model.Payment;
import br.com.pedimova.payment.domain.model.PaymentRequest;
import br.com.pedimova.payment.domain.repository.CancelledOrders;
import br.com.pedimova.payment.domain.repository.PaymentRepository;
import br.com.pedimova.payment.domain.repository.ProcessedEvents;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Takes in what the orders tell: one asks for its payment, or was cancelled (ADR 0026).
 * The news may come more than once and out of order, and each order still has one payment
 * at most (RN19) and is undone once (RN14, RN25). The provider is not called from here:
 * what is left to do there is written down with the payment.
 */
@Service
@Transactional
public class OrderNewsService {

	static final String CONSUMER = "payments.orders";

	private final ProcessedEvents processedEvents;

	private final CancelledOrders cancelledOrders;

	private final PaymentRepository paymentRepository;

	private final Clock clock;

	OrderNewsService(ProcessedEvents processedEvents, CancelledOrders cancelledOrders,
			PaymentRepository paymentRepository, Clock clock) {
		this.processedEvents = processedEvents;
		this.cancelledOrders = cancelledOrders;
		this.paymentRepository = paymentRepository;
		this.clock = clock;
	}

	/** The order waits for its payment. */
	public void paymentRequested(UUID eventId, PaymentRequest request) {
		if (!this.processedEvents.add(CONSUMER, eventId)) {
			return;
		}
		this.cancelledOrders.hold(request.orderId());
		if (this.paymentRepository.existsByOrderId(request.orderId())) {
			return;
		}
		Payment payment = new Payment(request, this.clock.instant());
		if (this.cancelledOrders.contains(request.orderId())) {
			payment.orderCancelled(false, this.clock.instant());
		}
		this.paymentRepository.save(payment);
	}

	/**
	 * The order was cancelled, by a person or by the platform itself.
	 * @param wasPaid whether it was already paid: what goes back is then no late payment
	 */
	public void orderCancelled(UUID eventId, UUID orderId, boolean wasPaid) {
		if (!this.processedEvents.add(CONSUMER, eventId)) {
			return;
		}
		this.cancelledOrders.hold(orderId);
		Optional<Payment> payment = this.paymentRepository.findByOrderIdToChange(orderId);
		if (payment.isPresent()) {
			payment.get().orderCancelled(wasPaid, this.clock.instant());
		}
		else {
			this.cancelledOrders.add(orderId);
		}
	}

}
