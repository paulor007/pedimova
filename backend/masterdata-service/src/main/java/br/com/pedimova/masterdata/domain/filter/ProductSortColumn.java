package br.com.pedimova.masterdata.domain.filter;

import org.springframework.data.domain.Sort;

/**
 * The columns the product list can be sorted by, each with the field of the entity behind
 * it.
 */
public enum ProductSortColumn {

	SKU("sku"), NAME("name"), PRICE("priceCents");

	private final String property;

	ProductSortColumn(String property) {
		this.property = property;
	}

	/**
	 * The order of the list by this column. Rows that tie in it keep the standard order
	 * of the list, by SKU, so that the same request always brings the same page.
	 */
	public Sort sort(Sort.Direction direction) {
		Sort asked = Sort.by(direction, this.property);
		return (this != SKU) ? asked.and(Sort.by(SKU.property)) : asked;
	}

}
