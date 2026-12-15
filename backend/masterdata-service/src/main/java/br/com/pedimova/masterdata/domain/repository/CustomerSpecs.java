package br.com.pedimova.masterdata.domain.repository;

import java.util.Locale;

import br.com.pedimova.masterdata.domain.filter.CustomerFilter;
import br.com.pedimova.masterdata.domain.model.Customer;

import org.springframework.data.jpa.domain.Specification;

/**
 * The filters of the customer list, as Specifications, in the same way as ProductSpecs.
 */
public final class CustomerSpecs {

	private CustomerSpecs() {
	}

	public static Specification<Customer> usingFilter(CustomerFilter filter) {
		return Specification.allOf(text(filter.search()), active(filter.active()));
	}

	// Part of the name, accents and capitals aside, or part of the document,
	// typed as a person reads it: "529.982" finds 52998224725.
	private static Specification<Customer> text(String search) {
		if (search == null || search.isBlank()) {
			return Specification.unrestricted();
		}
		String name = TextSearch.pattern(search);
		String document = documentPart(search);
		if (document.isEmpty()) {
			return (root, query, cb) -> TextSearch.matches(cb, root.get("name"), name);
		}
		return (root, query, cb) -> cb.or(TextSearch.matches(cb, root.get("name"), name),
				cb.like(root.get("document"), "%" + document + "%"));
	}

	private static Specification<Customer> active(Boolean active) {
		if (active == null) {
			return Specification.unrestricted();
		}
		return (root, query, cb) -> cb.equal(root.get("active"), active);
	}

	// The letters and digits of the search, as documents are stored: without
	// punctuation, and with capitals for the letters of an alphanumeric CNPJ.
	// Nothing else is left, so no character of LIKE gets through.
	private static String documentPart(String search) {
		return search.toUpperCase(Locale.ROOT).replaceAll("[^0-9A-Z]", "");
	}

}
