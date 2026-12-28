package br.com.pedimova.order.domain.service;

import java.util.UUID;

import br.com.pedimova.order.domain.model.Order;
import br.com.pedimova.order.domain.model.OrderStatus;
import br.com.pedimova.order.domain.repository.OrderRepository;
import br.com.pedimova.order.domain.repository.ProcessedEvents;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Moves the orders on with the answers of the stock (ADR 0023). An answer counts only
 * while the order waits for it: one that comes late or again finds the order further on,
 * or cancelled, and changes nothing (RN14, RN24).
 */
@Service
@Transactional
public class StockAnswerService {

	static final String CONSUMER = "orders.stock";

	private final ProcessedEvents processedEvents;

	private final OrderRepository orderRepository;

	StockAnswerService(ProcessedEvents processedEvents, OrderRepository orderRepository) {
		this.processedEvents = processedEvents;
		this.orderRepository = orderRepository;
	}

	/** The stock holds every unit of the order: now it waits for the payment. */
	public void reserved(UUID eventId, UUID orderId) {
		if (this.processedEvents.add(CONSUMER, eventId)) {
			Order order = toChange(orderId);
			if (order.getStatus() == OrderStatus.PENDING) {
				order.awaitPayment();
			}
		}
	}

	/** Some product is short, and the stock holds nothing: the order ends (RN07). */
	public void rejected(UUID eventId, UUID orderId) {
		if (this.processedEvents.add(CONSUMER, eventId)) {
			Order order = toChange(orderId);
			if (order.getStatus() == OrderStatus.PENDING) {
				order.cancelForLackOfStock();
			}
		}
	}

	// The stock only answers what this service asked: an order that is not here is a
	// mistake to look into, and the message is set aside for that.
	private Order toChange(UUID orderId) {
		return this.orderRepository.findByIdToChange(orderId)
			.orElseThrow(() -> new IllegalStateException("The stock answered an order that does not exist"));
	}

}
