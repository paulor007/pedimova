package br.com.pedimova.masterdata.product.domain;

import org.springframework.data.domain.Sort;

/**
 * What the product list asks for. Filters left null do not filter.
 */
public record ProductQuery(String search, ProductCategory category, Boolean active, ProductSortColumn sortColumn,
		Sort.Direction direction, int page) {

	// Rows that tie in the column asked for keep the standard order of the
	// list, by SKU, so that the same request always brings the same page.
	Sort order() {
		Sort asked = Sort.by(this.direction, this.sortColumn.property());
		return (this.sortColumn != ProductSortColumn.SKU) ? asked.and(Sort.by(ProductSortColumn.SKU.property()))
				: asked;
	}

}
