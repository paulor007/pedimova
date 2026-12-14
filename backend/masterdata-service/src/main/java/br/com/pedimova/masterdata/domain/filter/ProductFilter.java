package br.com.pedimova.masterdata.domain.filter;

import br.com.pedimova.masterdata.domain.model.ProductCategory;

/**
 * What the product list filters by. A filter left null does not filter.
 */
public record ProductFilter(String search, ProductCategory category, Boolean active) {

}
