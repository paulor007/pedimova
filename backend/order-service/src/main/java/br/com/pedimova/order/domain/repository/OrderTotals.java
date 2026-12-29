package br.com.pedimova.order.domain.repository;

import java.util.List;

import br.com.pedimova.order.domain.filter.OrderFilter;
import br.com.pedimova.order.domain.model.Order;
import br.com.pedimova.order.domain.model.OrderStatus;
import br.com.pedimova.order.domain.model.StatusTotal;
import jakarta.persistence.EntityManager;
import jakarta.persistence.criteria.CriteriaBuilder;
import jakarta.persistence.criteria.CriteriaQuery;
import jakarta.persistence.criteria.Path;
import jakarta.persistence.criteria.Predicate;
import jakarta.persistence.criteria.Root;

import org.springframework.stereotype.Repository;

/**
 * Sums of the orders, made by PostgreSQL in a single query: a Specification finds rows
 * and does not group them. The filters are those of the list, so what is counted here is
 * what the list shows.
 */
@Repository
public class OrderTotals {

	private final EntityManager entityManager;

	OrderTotals(EntityManager entityManager) {
		this.entityManager = entityManager;
	}

	/** The orders the filter finds, by situation; one without orders is left out. */
	public List<StatusTotal> byStatus(OrderFilter filter) {
		CriteriaBuilder cb = this.entityManager.getCriteriaBuilder();
		CriteriaQuery<StatusTotal> query = cb.createQuery(StatusTotal.class);
		Root<Order> order = query.from(Order.class);
		Path<OrderStatus> status = order.get("status");
		query.select(cb.construct(StatusTotal.class, status, cb.count(order), cb.sum(order.<Long>get("totalCents"))))
			.groupBy(status);
		Predicate found = OrderSpecs.usingFilter(filter).toPredicate(order, query, cb);
		if (found != null) {
			query.where(found);
		}
		return this.entityManager.createQuery(query).getResultList();
	}

}
