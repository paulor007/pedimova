package br.com.pedimova.payment.domain.filter;

import java.time.Instant;
import java.util.Set;

import br.com.pedimova.payment.domain.model.PaymentMethod;
import br.com.pedimova.payment.domain.model.PaymentStatus;

/**
 * What the list of payments filters by (RF23).
 *
 * @param statuses payments in any of these situations; empty means all
 * @param methods payments made in any of these ways; empty means both
 * @param createdFrom created at this moment or later; null does not filter
 * @param createdBefore created before this moment, so that one period follows another;
 * null does not filter
 * @param lab only the payments of the lab, or only the others; null means both
 * @param labSession the payments of one session of the lab; null does not filter
 */
public record PaymentFilter(Set<PaymentStatus> statuses, Set<PaymentMethod> methods, Instant createdFrom,
		Instant createdBefore, Boolean lab, String labSession) {

	public PaymentFilter {
		statuses = (statuses != null) ? Set.copyOf(statuses) : Set.of();
		methods = (methods != null) ? Set.copyOf(methods) : Set.of();
	}

}
