package br.com.pedimova.order.domain.service;

import java.util.Optional;
import java.util.UUID;

import br.com.pedimova.order.core.data.DatabaseConstraints;
import br.com.pedimova.order.domain.exception.IdempotencyKeyReusedException;
import br.com.pedimova.order.domain.model.Account;
import br.com.pedimova.order.domain.model.Order;
import br.com.pedimova.order.domain.model.OrderDraft;
import br.com.pedimova.order.domain.model.OrderRecords;
import br.com.pedimova.order.domain.repository.OrderRepository;

import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * The creation of the orders (RF12). The masterdata service marks the customer and the
 * products as used, and only then is anything written here (RN17). That call goes over
 * the network, so it is made with no transaction open: this class says where each
 * transaction starts, instead of the annotation of the other services.
 */
@Service
public class OrderCreationService {

	private static final String KEY_UNIQUE = "customer_order_idempotency_key_unique";

	private final OrderRepository orderRepository;

	private final Masterdata masterdata;

	private final TransactionTemplate transactionTemplate;

	OrderCreationService(OrderRepository orderRepository, Masterdata masterdata,
			TransactionTemplate transactionTemplate) {
		this.orderRepository = orderRepository;
		this.masterdata = masterdata;
		this.transactionTemplate = transactionTemplate;
	}

	/**
	 * Creates the order, once for each key (RN12): asked again with the same key, it
	 * answers the order already created, as it is now.
	 * @param labSession the session of the lab it is created in (RN27), or null
	 */
	public Order create(UUID key, OrderDraft draft, Account account, String labSession) {
		Optional<Order> created = created(key, draft, account);
		if (created.isPresent()) {
			return created.get();
		}
		OrderRecords records = this.masterdata.take(draft.customerId(), draft.productIds());
		try {
			return this.transactionTemplate.execute(
					(status) -> this.orderRepository.saveAndFlush(new Order(draft, records, account, key, labSession)));
		}
		catch (DataIntegrityViolationException ex) {
			// The same request, sent twice at the same instant: the other one got here
			// first, and its order is the answer to both.
			if (DatabaseConstraints.violated(ex, KEY_UNIQUE)) {
				return created(key, draft, account).orElseThrow(() -> ex);
			}
			throw ex;
		}
	}

	private Optional<Order> created(UUID key, OrderDraft draft, Account account) {
		return this.transactionTemplate.execute((status) -> {
			Optional<Order> order = this.orderRepository.findByIdempotencyKey(key);
			if (order.isPresent() && !order.get().isWhatWasAsked(draft, account)) {
				throw new IdempotencyKeyReusedException();
			}
			return order.map(Order::whole);
		});
	}

}
