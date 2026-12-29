package br.com.pedimova.order.domain.service;

import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

import br.com.pedimova.order.core.data.Paging;
import br.com.pedimova.order.domain.exception.OrderNotFoundException;
import br.com.pedimova.order.domain.filter.OrderFilter;
import br.com.pedimova.order.domain.filter.OrderSortColumn;
import br.com.pedimova.order.domain.model.CustomerOrders;
import br.com.pedimova.order.domain.model.Order;
import br.com.pedimova.order.domain.model.OrderIndicators;
import br.com.pedimova.order.domain.repository.OrderRepository;
import br.com.pedimova.order.domain.repository.OrderSpecs;
import br.com.pedimova.order.domain.repository.OrderTotals;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * What the screens read of the orders. Whatever a response needs is loaded before the
 * method ends, because nothing reaches the database after that (open-in-view is off).
 */
@Service
@Transactional(readOnly = true)
public class OrderService {

	private final OrderRepository orderRepository;

	private final OrderTotals orderTotals;

	OrderService(OrderRepository orderRepository, OrderTotals orderTotals) {
		this.orderRepository = orderRepository;
		this.orderTotals = orderTotals;
	}

	// Count first, so that a page outside the list reads the nearest one.
	public Page<Order> list(OrderFilter filter, OrderSortColumn sortColumn, Sort.Direction direction, int page) {
		Specification<Order> specification = OrderSpecs.usingFilter(filter);
		long total = this.orderRepository.count(specification);
		return this.orderRepository.findAll(specification, Paging.request(page, total, sortColumn.sort(direction)));
	}

	/** The indicators of the orders the filter finds, the same the list would show. */
	public OrderIndicators indicators(OrderFilter filter) {
		return new OrderIndicators(this.orderTotals.byStatus(filter));
	}

	/** How many orders each of these customers has, in the order they were asked. */
	public List<CustomerOrders> countByCustomer(Set<UUID> customerIds) {
		Map<UUID, CustomerOrders> found = this.orderRepository.countByCustomer(customerIds)
			.stream()
			.collect(Collectors.toMap(CustomerOrders::customerId, Function.identity()));
		return customerIds.stream().map((id) -> found.getOrDefault(id, new CustomerOrders(id, 0))).toList();
	}

	/** The order with its items and its history. */
	public Order findOrFail(long number) {
		return this.orderRepository.findByNumber(number).orElseThrow(() -> new OrderNotFoundException(number)).whole();
	}

}
