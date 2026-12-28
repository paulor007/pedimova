package br.com.pedimova.inventory.api.controller;

import java.util.Objects;
import java.util.stream.Stream;

import br.com.pedimova.inventory.domain.model.Account;

import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;

/**
 * The account of the access token of the request. Every route that uses it is closed to a
 * request without a token (AccessRules), so there is always one.
 */
final class CurrentAccount {

	private CurrentAccount() {
	}

	// The name of the person, as the screens show it; without one, the user name.
	static Account get() {
		Jwt token = (Jwt) SecurityContextHolder.getContext().getAuthentication().getPrincipal();
		String name = Stream.of("name", "preferred_username")
			.map(token::getClaimAsString)
			.filter(Objects::nonNull)
			.findFirst()
			.orElse(token.getSubject());
		return new Account(token.getSubject(), name);
	}

}
