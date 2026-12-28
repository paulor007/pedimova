package br.com.pedimova.order.domain.service;

import br.com.pedimova.order.core.data.Paging;
import br.com.pedimova.order.domain.exception.OrderNotFoundException;
import br.com.pedimova.order.domain.filter.OrderFilter;
import br.com.pedimova.order.domain.filter.OrderSortColumn;
import br.com.pedimova.order.domain.model.Order;
import br.com.pedimova.order.domain.repository.OrderRepository;
import br.com.pedimova.order.domain.repository.OrderSpecs;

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

	OrderService(OrderRepository orderRepository) {
		this.orderRepository = orderRepository;
	}

	// Count first, so that a page outside the list reads the nearest one.
	public Page<Order> list(OrderFilter filter, OrderSortColumn sortColumn, Sort.Direction direction, int page) {
		Specification<Order> specification = OrderSpecs.usingFilter(filter);
		long total = this.orderRepository.count(specification);
		return this.orderRepository.findAll(specification, Paging.request(page, total, sortColumn.sort(direction)));
	}

	/** The order with its items and its history. */
	public Order findOrFail(long number) {
		return this.orderRepository.findByNumber(number).orElseThrow(() -> new OrderNotFoundException(number)).whole();
	}

}
