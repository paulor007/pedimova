package br.com.pedimova.payment.domain.filter;

import org.springframework.data.domain.Sort;

/**
 * The columns the list of payments can be sorted by, each with the field of the entity
 * behind it.
 */
public enum PaymentSortColumn {

	CREATED_AT("createdAt"), AMOUNT("amountCents"),

	/**
	 * Until when a PIX can be paid, for the panel (T03). It is asked together with the
	 * status AWAITING_PAYMENT: the payments in any other one may not have it.
	 */
	EXPIRES_AT("expiresAt");

	private final String property;

	PaymentSortColumn(String property) {
		this.property = property;
	}

	/**
	 * The order of the list by this column. Payments that tie go by the order they are
	 * of, in the same direction: the same request always brings the same page.
	 */
	public Sort sort(Sort.Direction direction) {
		return Sort.by(direction, this.property, "orderNumber");
	}

}
