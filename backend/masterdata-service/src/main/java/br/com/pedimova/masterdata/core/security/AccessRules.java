package br.com.pedimova.masterdata.core.security;

import java.util.EnumSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;

import org.springframework.http.HttpMethod;
import org.springframework.http.server.PathContainer;
import org.springframework.web.util.pattern.PathPattern;
import org.springframework.web.util.pattern.PathPatternParser;

/**
 * Who may call each route of the service: the permission matrix of the functional
 * specification (RF02) for products and customers, kept in this one place.
 * SecurityConfiguration enforces it and the OpenAPI description shows it; a route that no
 * rule names is refused to everyone.
 *
 * <ul>
 * <li>products: the four profiles read them; only ADMIN changes them;</li>
 * <li>customers: ADMIN, ATTENDANT and FINANCE read them; ADMIN and ATTENDANT create and
 * edit them; only ADMIN activates and deactivates them; STOCK_CLERK does not see
 * them;</li>
 * <li>only ADMIN deletes products and customers for good (RN17).</li>
 * </ul>
 */
public final class AccessRules {

	/**
	 * The rules in the order they are checked: the first that matches a request decides.
	 */
	public static final List<Rule> RULES = List.of(
			// First of all: the changes of customers, below, would let ATTENDANT
			// delete them.
			Rule.deletions(List.of("/products/**", "/customers/**"), EnumSet.of(AccessProfile.ADMIN)),
			Rule.reads(List.of("/products", "/products/**"), EnumSet.allOf(AccessProfile.class)),
			Rule.changes(List.of("/products", "/products/**"), EnumSet.of(AccessProfile.ADMIN)),
			Rule.reads(List.of("/customers", "/customers/**"),
					EnumSet.of(AccessProfile.ADMIN, AccessProfile.ATTENDANT, AccessProfile.FINANCE)),
			// Before the other changes of customers, which would match it too.
			Rule.changes(List.of("/customers/*/active"), EnumSet.of(AccessProfile.ADMIN)), Rule.changes(
					List.of("/customers", "/customers/**"), EnumSet.of(AccessProfile.ADMIN, AccessProfile.ATTENDANT)));

	private static final PathPatternParser PARSER = new PathPatternParser();

	private AccessRules() {
	}

	/**
	 * The rule of a request.
	 * @param method the method of the request
	 * @param path the path, as in /products/{id}
	 * @return the first rule that matches, or empty when no rule does
	 */
	public static Optional<Rule> ruleFor(HttpMethod method, String path) {
		return RULES.stream().filter((rule) -> rule.matches(method, path)).findFirst();
	}

	/**
	 * Profiles that may call some routes.
	 *
	 * @param method the only method of the rule; null for every method
	 * @param patterns path patterns, as in /products/**
	 * @param profiles the profiles that may call them
	 */
	public record Rule(HttpMethod method, List<String> patterns, Set<AccessProfile> profiles) {

		public Rule {
			patterns = List.copyOf(patterns);
			profiles = Set.copyOf(profiles);
		}

		static Rule reads(List<String> patterns, Set<AccessProfile> profiles) {
			return new Rule(HttpMethod.GET, patterns, profiles);
		}

		static Rule changes(List<String> patterns, Set<AccessProfile> profiles) {
			return new Rule(null, patterns, profiles);
		}

		static Rule deletions(List<String> patterns, Set<AccessProfile> profiles) {
			return new Rule(HttpMethod.DELETE, patterns, profiles);
		}

		/**
		 * The profile names of the rule, in the order of the specification.
		 * @return names such as ADMIN and ATTENDANT
		 */
		public String[] profileNames() {
			return EnumSet.copyOf(this.profiles).stream().map(AccessProfile::name).toArray(String[]::new);
		}

		boolean matches(HttpMethod method, String path) {
			if (this.method != null && !this.method.equals(method)) {
				return false;
			}
			PathContainer container = PathContainer.parsePath(path);
			return this.patterns.stream()
				.map(PARSER::parse)
				.anyMatch((PathPattern pattern) -> pattern.matches(container));
		}

	}

}
