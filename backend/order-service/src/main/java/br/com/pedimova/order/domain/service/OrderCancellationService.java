package br.com.pedimova.order.domain.service;

import br.com.pedimova.order.domain.exception.OrderNotFoundException;
import br.com.pedimova.order.domain.exception.OutdatedVersionException;
import br.com.pedimova.order.domain.model.Account;
import br.com.pedimova.order.domain.model.Order;
import br.com.pedimova.order.domain.repository.OrderRepository;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The cancellation of an order by a person (RF17). The stock and the payments hear of it
 * by the outbox: one gives back the units it holds, and the other the money it has.
 */
@Service
@Transactional
public class OrderCancellationService {

	private final OrderRepository orderRepository;

	OrderCancellationService(OrderRepository orderRepository) {
		this.orderRepository = orderRepository;
	}

	/**
	 * Cancels the order.
	 * @param versionRead the version the person was looking at: over any other, nothing
	 * changes (RN23)
	 * @param reason what the person wrote, kept in the history
	 */
	public Order cancel(long number, long versionRead, String reason, Account account) {
		Order order = this.orderRepository.findByNumberToChange(number)
			.orElseThrow(() -> new OrderNotFoundException(number));
		if (order.getVersion() != versionRead) {
			throw new OutdatedVersionException(versionRead, order.getVersion());
		}
		order.cancel(account, reason);
		// Now, so that the answer has the new version and the moment of the change.
		this.orderRepository.flush();
		return order.whole();
	}

}
