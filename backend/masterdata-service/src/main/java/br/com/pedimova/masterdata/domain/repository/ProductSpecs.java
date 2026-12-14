package br.com.pedimova.masterdata.domain.repository;

import java.text.Normalizer;
import java.util.Locale;

import br.com.pedimova.masterdata.domain.filter.ProductFilter;
import br.com.pedimova.masterdata.domain.model.Product;
import br.com.pedimova.masterdata.domain.model.ProductCategory;
import jakarta.persistence.criteria.CriteriaBuilder;
import jakarta.persistence.criteria.Expression;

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
		String pattern = "%" + escapeWildcards(fold(search.strip())) + "%";
		return (root, query, cb) -> cb.or(cb.like(folded(cb, root.<String>get("name")), pattern, '\\'),
				cb.like(folded(cb, root.<String>get("sku")), pattern, '\\'));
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

	// In the database: lower(unaccent(column)). unaccent comes from the V2
	// migration; Hibernate passes the call on to PostgreSQL as it is.
	private static Expression<String> folded(CriteriaBuilder cb, Expression<String> column) {
		return cb.lower(cb.function("unaccent", String.class, column));
	}

	// The same change on the text typed: no accents, no capitals.
	private static String fold(String text) {
		String decomposed = Normalizer.normalize(text, Normalizer.Form.NFD);
		return decomposed.replaceAll("\\p{M}", "").toLowerCase(Locale.ROOT);
	}

	// In LIKE, % and _ stand for any text and any character. A search for
	// "50%" means those characters themselves, so they go escaped.
	private static String escapeWildcards(String text) {
		return text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
	}

}
