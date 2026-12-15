package br.com.pedimova.masterdata.domain.repository;

import br.com.pedimova.masterdata.domain.filter.ProductFilter;
import br.com.pedimova.masterdata.domain.model.Product;
import br.com.pedimova.masterdata.domain.model.ProductCategory;

import org.springframework.data.jpa.domain.Specification;

/**
 * The filters of the product list, as Specifications: pieces of a WHERE clause that
 * Spring Data joins with AND. A filter left empty adds nothing. They stay in the domain,
 * next to the repository: the service uses them, and Specification is a pattern of
 * domain-driven design itself.
 */
public final class ProductSpecs {

	private ProductSpecs() {
	}

	public static Specification<Product> usingFilter(ProductFilter filter) {
		return Specification.allOf(text(filter.search()), category(filter.category()), active(filter.active()));
	}

	// Part of the name or of the SKU, accents and capitals aside, as the
	// screens search.
	private static Specification<Product> text(String search) {
		if (search == null || search.isBlank()) {
			return Specification.unrestricted();
		}
		String pattern = TextSearch.pattern(search);
		return (root, query, cb) -> cb.or(TextSearch.matches(cb, root.get("name"), pattern),
				TextSearch.matches(cb, root.get("sku"), pattern));
	}

	private static Specification<Product> category(ProductCategory category) {
		if (category == null) {
			return Specification.unrestricted();
		}
		return (root, query, cb) -> cb.equal(root.get("category"), category);
	}

	private static Specification<Product> active(Boolean active) {
		if (active == null) {
			return Specification.unrestricted();
		}
		return (root, query, cb) -> cb.equal(root.get("active"), active);
	}

}
