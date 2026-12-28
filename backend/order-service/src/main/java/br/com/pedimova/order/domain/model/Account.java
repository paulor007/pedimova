package br.com.pedimova.order.domain.model;

import java.util.Objects;

import br.com.pedimova.order.core.security.AccessProfile;

/**
 * Who did something to an order (RN16).
 *
 * @param id the subject of the access token: the identity provider never changes it
 * @param name the name of the person at that moment, as the screens show it
 * @param profile the profile of the account at that moment
 */
public record Account(String id, String name, AccessProfile profile) {

	public Account {
		Objects.requireNonNull(id, "an account always has an id");
		Objects.requireNonNull(name, "an account always has a name");
		Objects.requireNonNull(profile, "an account always has a profile");
	}

}
