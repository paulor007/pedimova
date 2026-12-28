package br.com.pedimova.inventory.domain.filter;

import org.springframework.data.domain.Sort;

/**
 * The columns the list of balances can be sorted by, each with the field of the entity
 * behind it.
 */
public enum BalanceSortColumn {

	SKU("sku"), AVAILABLE("available");

	private final String property;

	BalanceSortColumn(String property) {
		this.property = property;
	}

	/**
	 * The order of the list by this column. Rows that tie keep the order by SKU and then
	 * by id, since two copies may hold the same SKU for a moment: the same request always
	 * brings the same page.
	 */
	public Sort sort(Sort.Direction direction) {
		Sort asked = Sort.by(direction, this.property);
		Sort settled = (this != SKU) ? asked.and(Sort.by(SKU.property)) : asked;
		return settled.and(Sort.by("productId"));
	}

}
