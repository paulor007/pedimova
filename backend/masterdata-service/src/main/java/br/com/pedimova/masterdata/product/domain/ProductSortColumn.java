package br.com.pedimova.masterdata.product.domain;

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

	String property() {
		return this.property;
	}

}
