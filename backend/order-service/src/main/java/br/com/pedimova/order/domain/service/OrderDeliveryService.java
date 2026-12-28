package br.com.pedimova.order.domain.service;

import java.util.function.Consumer;

import br.com.pedimova.order.domain.model.Account;
import br.com.pedimova.order.domain.model.Order;
import br.com.pedimova.order.domain.repository.OrderRepository;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The way of a paid order to the customer, one step at a time (RF15). Each step is made
 * over the version the person was looking at: over any other, nothing changes (RN23), as
 * when somebody else cancelled the order in the meantime.
 */
@Service
@Transactional
public class OrderDeliveryService {

	private final OrderRepository orderRepository;

	OrderDeliveryService(OrderRepository orderRepository) {
		this.orderRepository = orderRepository;
	}

	public Order startPicking(long number, long versionRead, Account account) {
		return change(number, versionRead, (order) -> order.startPicking(account));
	}

	/**
	 * Sends the order off. The stock hears of it by the outbox.
	 * @param trackingCode of the carrier, or null when there is none
	 */
	public Order ship(long number, long versionRead, String trackingCode, Account account) {
		return change(number, versionRead, (order) -> order.ship(account, trackingCode));
	}

	public Order confirmDelivery(long number, long versionRead, Account account) {
		return change(number, versionRead, (order) -> order.confirmDelivery(account));
	}

	private Order change(long number, long versionRead, Consumer<Order> step) {
		Order order = this.orderRepository.findToChangeOver(number, versionRead);
		step.accept(order);
		// Now, so that the answer has the new version and the moment of the change.
		this.orderRepository.flush();
		return order.whole();
	}

}
