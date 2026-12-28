package br.com.pedimova.order.domain.filter;

import org.springframework.data.domain.Sort;

/**
 * The columns the list of orders can be sorted by, each with the field of the entity
 * behind it.
 */
public enum OrderSortColumn {

	CREATED_AT("createdAt"), TOTAL("totalCents");

	private final String property;

	OrderSortColumn(String property) {
		this.property = property;
	}

	/**
	 * The order of the list by this column. Orders that tie go by number, in the same
	 * direction: the same request always brings the same page.
	 */
	public Sort sort(Sort.Direction direction) {
		return Sort.by(direction, this.property, "number");
	}

}
