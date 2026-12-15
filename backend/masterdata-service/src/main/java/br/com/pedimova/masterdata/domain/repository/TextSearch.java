package br.com.pedimova.masterdata.domain.repository;

import java.text.Normalizer;
import java.util.Locale;

import jakarta.persistence.criteria.CriteriaBuilder;
import jakarta.persistence.criteria.Expression;
import jakarta.persistence.criteria.Predicate;

/**
 * The search of the lists: part of a text, accents and capitals aside, as the screens
 * search. "pressao" finds "Panela de pressão", and "50%" finds those characters
 * themselves.
 */
final class TextSearch {

	private TextSearch() {
	}

	/** The LIKE pattern of a search typed by a person: anywhere in the text. */
	static String pattern(String search) {
		return "%" + escapeWildcards(fold(search.strip())) + "%";
	}

	/** The column holds the pattern, both without accents or capitals. */
	static Predicate matches(CriteriaBuilder cb, Expression<String> column, String pattern) {
		return cb.like(folded(cb, column), pattern, '\\');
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
