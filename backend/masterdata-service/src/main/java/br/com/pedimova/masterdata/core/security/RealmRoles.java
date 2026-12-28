package br.com.pedimova.masterdata.core.security;

import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import org.springframework.core.convert.converter.Converter;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.jwt.Jwt;

/**
 * The authorities of an access token: the realm role Keycloak writes in
 * realm_access.roles that is one of the four profiles. Roles anywhere else in the token,
 * such as a top-level roles claim or the roles of another client, grant nothing; so does
 * a role written in other letters or with the ROLE_ prefix. An account has exactly one
 * profile (ADR 0014): a token with two or more grants nothing, so the API never allows
 * what the screens, which use a single profile, do not offer.
 *
 * <p>
 * The other services enter with accounts of their own, which have one role of theirs,
 * RECORD_USE or ORDER_RECORDS, and no profile (ADR 0020, ADR 0022). It counts as one
 * more: with a profile beside it, the token grants nothing.
 */
public final class RealmRoles implements Converter<Jwt, Collection<GrantedAuthority>> {

	/**
	 * The role of a service that registers the use of a record before it writes about it
	 * (RN17). It opens that route and nothing else.
	 */
	static final String RECORD_USE = "RECORD_USE";

	/**
	 * The role of the service of the orders, which copies the customer and the products
	 * into each new order (RN03, RN17). It is not RECORD_USE: the stock has no business
	 * with the name of a customer.
	 */
	static final String ORDER_RECORDS = "ORDER_RECORDS";

	static final String REALM_ACCESS = "realm_access";

	static final String ROLES = "roles";

	@Override
	public Collection<GrantedAuthority> convert(Jwt jwt) {
		if (!(jwt.getClaims().get(REALM_ACCESS) instanceof Map<?, ?> realmAccess)) {
			return List.of();
		}
		if (!(realmAccess.get(ROLES) instanceof Collection<?> roles)) {
			return List.of();
		}
		List<String> authorities = roles.stream()
			.filter(String.class::isInstance)
			.map(String.class::cast)
			.flatMap((role) -> authorityOf(role).stream())
			.distinct()
			.toList();

		if (authorities.size() != 1) {
			return List.of();
		}

		return List.of(new SimpleGrantedAuthority(authorities.getFirst()));
	}

	private static Optional<String> authorityOf(String role) {
		if (RECORD_USE.equals(role) || ORDER_RECORDS.equals(role)) {
			return Optional.of("ROLE_" + role);
		}
		return AccessProfile.named(role).map(AccessProfile::authority);
	}

}
