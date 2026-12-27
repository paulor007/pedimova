package br.com.pedimova.masterdata.api.controller;

import br.com.pedimova.masterdata.domain.model.Account;

import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;

/**
 * The account of the access token of the request. Every route that uses it is closed to a
 * request without a token (AccessRules), so there is always one.
 */
final class CurrentAccount {

	private CurrentAccount() {
	}

	static Account get() {
		Jwt token = (Jwt) SecurityContextHolder.getContext().getAuthentication().getPrincipal();
		return new Account(token.getSubject(), token.getClaimAsString("preferred_username"));
	}

}
