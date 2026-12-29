package br.com.pedimova.order.domain.repository;

import java.time.Instant;
import java.util.Set;
import java.util.UUID;

import br.com.pedimova.order.domain.filter.OrderFilter;
import br.com.pedimova.order.domain.model.Order;
import br.com.pedimova.order.domain.model.OrderStatus;

import org.springframework.data.jpa.domain.Specification;

/**
 * The filters of the list of orders, as Specifications: pieces of a WHERE clause that
 * Spring Data joins with AND. A filter left empty adds nothing.
 */
public final class OrderSpecs {

	private OrderSpecs() {
	}

	public static Specification<Order> usingFilter(OrderFilter filter) {
		return Specification.allOf(number(filter.search()), inAnyOf(filter.statuses()), ofCustomer(filter.customerId()),
				createdFrom(filter.createdFrom()), createdBefore(filter.createdBefore()), ofTheLab(filter.lab()),
				ofLabSession(filter.labSession()));
	}

	// Part of the number, as people write it: #1042 or 1042. In LIKE, % and _ stand
	// for any text, and no number has them: what is not a number finds nothing.
	private static Specification<Order> number(String search) {
		String digits = (search != null) ? search.strip().replaceFirst("^#", "") : "";
		if (digits.isEmpty()) {
			return Specification.unrestricted();
		}
		if (!digits.chars().allMatch((digit) -> digit >= '0' && digit <= '9')) {
			return (root, query, cb) -> cb.disjunction();
		}
		return (root, query, cb) -> cb.like(root.<Long>get("number").cast(String.class), "%" + digits + "%");
	}

	private static Specification<Order> inAnyOf(Set<OrderStatus> statuses) {
		if (statuses.isEmpty()) {
			return Specification.unrestricted();
		}
		return (root, query, cb) -> root.get("status").in(statuses);
	}

	private static Specification<Order> ofCustomer(UUID customerId) {
		if (customerId == null) {
			return Specification.unrestricted();
		}
		return (root, query, cb) -> cb.equal(root.get("customerId"), customerId);
	}

	private static Specification<Order> createdFrom(Instant moment) {
		if (moment == null) {
			return Specification.unrestricted();
		}
		return (root, query, cb) -> cb.greaterThanOrEqualTo(root.<Instant>get("createdAt"), moment);
	}

	private static Specification<Order> createdBefore(Instant moment) {
		if (moment == null) {
			return Specification.unrestricted();
		}
		return (root, query, cb) -> cb.lessThan(root.<Instant>get("createdAt"), moment);
	}

	private static Specification<Order> ofTheLab(Boolean lab) {
		if (lab == null) {
			return Specification.unrestricted();
		}
		return (root, query, cb) -> lab ? root.get("labSession").isNotNull() : root.get("labSession").isNull();
	}

	private static Specification<Order> ofLabSession(String code) {
		if (code == null) {
			return Specification.unrestricted();
		}
		return (root, query, cb) -> cb.equal(root.get("labSession"), code);
	}

}
