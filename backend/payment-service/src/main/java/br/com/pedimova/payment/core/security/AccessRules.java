package br.com.pedimova.payment.core.security;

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
 * specification (RF02) for the payments, kept in this one place. SecurityConfiguration
 * enforces it and the OpenAPI description shows it; a route that no rule names is refused
 * to everyone.
 *
 * <ul>
 * <li>all but STOCK_CLERK read the payments;</li>
 * <li>only ADMIN plays the customer in the simulated provider, for a demonstration.</li>
 * </ul>
 */
public final class AccessRules {

	/**
	 * The rules in the order they are checked: the first that matches a request decides.
	 */
	public static final List<Rule> RULES = List.of(
			Rule.reads(List.of("/payments", "/payments/*", "/payments/orders/*"),
					EnumSet.of(AccessProfile.ADMIN, AccessProfile.ATTENDANT, AccessProfile.FINANCE)),
			Rule.creations(List.of("/payments/*/simulated-payment", "/payments/*/simulated-refusal",
					"/payments/*/simulated-confirmation"), EnumSet.of(AccessProfile.ADMIN)));

	private static final PathPatternParser PARSER = new PathPatternParser();

	private AccessRules() {
	}

	/**
	 * The rule of a request.
	 * @param method the method of the request
	 * @param path the path, as in /payments/{id}
	 * @return the first rule that matches, or empty when no rule does
	 */
	public static Optional<Rule> ruleFor(HttpMethod method, String path) {
		return RULES.stream().filter((rule) -> rule.matches(method, path)).findFirst();
	}

	/**
	 * Profiles that may call some routes.
	 *
	 * @param method the method of the rule
	 * @param patterns path patterns, as in /payments/**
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

		static Rule creations(List<String> patterns, Set<AccessProfile> profiles) {
			return new Rule(HttpMethod.POST, patterns, profiles);
		}

		/**
		 * The profile names of the rule, in the order of the specification.
		 * @return names such as ADMIN and ATTENDANT
		 */
		public String[] profileNames() {
			return EnumSet.copyOf(this.profiles).stream().map(AccessProfile::name).toArray(String[]::new);
		}

		boolean matches(HttpMethod method, String path) {
			if (!this.method.equals(method)) {
				return false;
			}
			PathContainer container = PathContainer.parsePath(path);
			return this.patterns.stream()
				.map(PARSER::parse)
				.anyMatch((PathPattern pattern) -> pattern.matches(container));
		}

	}

}
