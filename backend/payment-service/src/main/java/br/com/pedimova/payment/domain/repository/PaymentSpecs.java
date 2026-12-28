package br.com.pedimova.payment.domain.repository;

import java.time.Instant;
import java.util.Set;

import br.com.pedimova.payment.domain.filter.PaymentFilter;
import br.com.pedimova.payment.domain.model.Payment;

import org.springframework.data.jpa.domain.Specification;

/**
 * The filters of the list of payments, as Specifications: pieces of a WHERE clause that
 * Spring Data joins with AND. A filter left empty adds nothing.
 */
public final class PaymentSpecs {

	private PaymentSpecs() {
	}

	public static Specification<Payment> usingFilter(PaymentFilter filter) {
		return Specification.allOf(anyOf("status", filter.statuses()), anyOf("method", filter.methods()),
				createdFrom(filter.createdFrom()), createdBefore(filter.createdBefore()));
	}

	private static Specification<Payment> anyOf(String field, Set<?> values) {
		if (values.isEmpty()) {
			return Specification.unrestricted();
		}
		return (root, query, cb) -> root.get(field).in(values);
	}

	private static Specification<Payment> createdFrom(Instant moment) {
		if (moment == null) {
			return Specification.unrestricted();
		}
		return (root, query, cb) -> cb.greaterThanOrEqualTo(root.<Instant>get("createdAt"), moment);
	}

	private static Specification<Payment> createdBefore(Instant moment) {
		if (moment == null) {
			return Specification.unrestricted();
		}
		return (root, query, cb) -> cb.lessThan(root.<Instant>get("createdAt"), moment);
	}

}
