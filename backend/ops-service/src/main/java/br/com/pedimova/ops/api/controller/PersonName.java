package br.com.pedimova.ops.api.controller;

import java.util.Objects;
import java.util.stream.Stream;

import org.springframework.security.oauth2.jwt.Jwt;

/**
 * Who is behind a token.
 */
final class PersonName {

	private PersonName() {
	}

	/** The name of the person, as the screens show it; without one, the user name. */
	static String in(Jwt token) {
		return Stream.of("name", "preferred_username")
			.map(token::getClaimAsString)
			.filter(Objects::nonNull)
			.findFirst()
			.orElse(token.getSubject());
	}

}
