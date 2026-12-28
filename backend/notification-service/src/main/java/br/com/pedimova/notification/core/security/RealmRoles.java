package br.com.pedimova.notification.core.security;

import java.util.Collection;
import java.util.List;
import java.util.Map;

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
		if (!(jwt.getClaims().get(REALM_ACCESS) instanceof Map<?, ?> realmAccess)) {
			return List.of();
		}
		if (!(realmAccess.get(ROLES) instanceof Collection<?> roles)) {
			return List.of();
		}
		List<AccessProfile> profiles = roles.stream()
			.filter(String.class::isInstance)
			.map(String.class::cast)
			.flatMap((role) -> AccessProfile.named(role).stream())
			.distinct()
			.toList();

		if (profiles.size() != 1) {
			return List.of();
		}

		return List.of(new SimpleGrantedAuthority(profiles.getFirst().authority()));
	}

}
