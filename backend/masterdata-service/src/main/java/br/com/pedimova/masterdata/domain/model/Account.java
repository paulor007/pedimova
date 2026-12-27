package br.com.pedimova.masterdata.domain.model;

import java.util.Objects;

/**
 * Who asked for something that has to be recorded, such as a deletion (RN17).
 *
 * @param id the subject of the access token: the identity provider never changes it
 * @param name the user name at that moment, for a person to read; it may be missing
 */
public record Account(String id, String name) {

	public Account {
		Objects.requireNonNull(id, "an account always has an id");
	}

}
