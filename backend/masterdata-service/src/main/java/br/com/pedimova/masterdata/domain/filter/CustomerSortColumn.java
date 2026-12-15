package br.com.pedimova.masterdata.domain.filter;

import org.springframework.data.domain.Sort;

/**
 * The columns the customer list can be sorted by, each with the field of the entity
 * behind it. The screens also sort by the number of orders, which comes with the orders
 * and not from this service.
 */
public enum CustomerSortColumn {

	NAME("name");

	private final String property;

	CustomerSortColumn(String property) {
		this.property = property;
	}

	/**
	 * The order of the list by this column. Customers with the same name follow the order
	 * of their documents, which never repeat, so that the same request always brings the
	 * same page.
	 */
	public Sort sort(Sort.Direction direction) {
		return Sort.by(direction, this.property).and(Sort.by("document"));
	}

}
