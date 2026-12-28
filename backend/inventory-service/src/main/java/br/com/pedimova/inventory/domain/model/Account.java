package br.com.pedimova.inventory.domain.model;

import java.util.Objects;

/**
 * Who made a change of the stock (RF10).
 *
 * @param id the subject of the access token: the identity provider never changes it
 * @param name the name of the person at that moment, as the screens show it
 */
public record Account(String id, String name) {

	public Account {
		Objects.requireNonNull(id, "an account always has an id");
		Objects.requireNonNull(name, "an account always has a name");
	}

}
