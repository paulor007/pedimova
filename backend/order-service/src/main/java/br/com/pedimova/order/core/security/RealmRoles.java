package br.com.pedimova.order.core.security;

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
 */
public final class RealmRoles implements Converter<Jwt, Collection<GrantedAuthority>> {

	static final String REALM_ACCESS = "realm_access";

	static final String ROLES = "roles";

	@Override
	public Collection<GrantedAuthority> convert(Jwt jwt) {
		return profileOf(jwt).stream()
			.<GrantedAuthority>map((profile) -> new SimpleGrantedAuthority(profile.authority()))
			.toList();
	}

	/** The profile of the account of this token, when it has exactly one. */
	public static Optional<AccessProfile> profileOf(Jwt jwt) {
		if (jwt.getClaims().get(REALM_ACCESS) instanceof Map<?, ?> realmAccess
				&& realmAccess.get(ROLES) instanceof Collection<?> roles) {
			return profileIn(roles);
		}
		return Optional.empty();
	}

	private static Optional<AccessProfile> profileIn(Collection<?> roles) {
		List<AccessProfile> profiles = roles.stream()
			.filter(String.class::isInstance)
			.map(String.class::cast)
			.flatMap((role) -> AccessProfile.named(role).stream())
			.distinct()
			.toList();
		return (profiles.size() == 1) ? Optional.of(profiles.getFirst()) : Optional.empty();
	}

}
