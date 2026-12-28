package br.com.pedimova.order.domain.service;

import java.util.UUID;
import java.util.function.Consumer;

import br.com.pedimova.order.domain.model.CancellationReason;
import br.com.pedimova.order.domain.model.Order;
import br.com.pedimova.order.domain.model.OrderStatus;
import br.com.pedimova.order.domain.model.Refund;
import br.com.pedimova.order.domain.repository.OrderRepository;
import br.com.pedimova.order.domain.repository.ProcessedEvents;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Moves the orders on with what came of their payments (ADR 0026). As with the stock, an
 * answer counts only while the order waits for it: an order that ended in the meantime
 * stays as it is, and whoever has the money gives it back (RN22, RN24).
 */
@Service
@Transactional
public class PaymentAnswerService {

	static final String CONSUMER = "orders.payments";

	private final ProcessedEvents processedEvents;

	private final OrderRepository orderRepository;

	PaymentAnswerService(ProcessedEvents processedEvents, OrderRepository orderRepository) {
		this.processedEvents = processedEvents;
		this.orderRepository = orderRepository;
	}

	/** The money is there, and the order may be put together (RF19). */
	public void approved(UUID eventId, UUID orderId) {
		onceWhileWaiting(eventId, orderId, Order::pay);
	}

	/**
	 * No payment will come, and the order ends (RN10, RN11, RN20). The stock hears of it
	 * and gives the units back.
	 */
	public void notPaid(UUID eventId, UUID orderId, CancellationReason reason) {
		onceWhileWaiting(eventId, orderId, (order) -> order.cancelForLackOfPayment(reason));
	}

	/** What had been paid went back (RF22). */
	public void refunded(UUID eventId, UUID orderId, Refund refund) {
		if (this.processedEvents.add(CONSUMER, eventId)) {
			toChange(orderId).giveBack(refund);
		}
	}

	private void onceWhileWaiting(UUID eventId, UUID orderId, Consumer<Order> change) {
		if (this.processedEvents.add(CONSUMER, eventId)) {
			Order order = toChange(orderId);
			if (order.getStatus() == OrderStatus.AWAITING_PAYMENT) {
				change.accept(order);
			}
		}
	}

	// The payments only answer what this service asked, as the stock does.
	private Order toChange(UUID orderId) {
		return this.orderRepository.findByIdToChange(orderId)
			.orElseThrow(() -> new IllegalStateException("The payments answered an order that does not exist"));
	}

}
