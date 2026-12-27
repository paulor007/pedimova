package br.com.pedimova.masterdata.core.data;

import java.util.Objects;

import jakarta.persistence.EntityManager;

import org.springframework.stereotype.Component;

/**
 * Tells the database which account is deleting a record. The trigger that writes the
 * history of deletions reads it from two settings that last until the end of the
 * transaction, so the next request of the same connection never inherits them.
 */
@Component
public class DeletionAuthor {

	private final EntityManager entityManager;

	DeletionAuthor(EntityManager entityManager) {
		this.entityManager = entityManager;
	}

	/**
	 * Names the account, for the deletions of the current transaction.
	 * @param id the subject of the access token
	 * @param name the user name, or null when the token does not bring one
	 */
	public void set(String id, String name) {
		this.entityManager.createNativeQuery("""
				SELECT set_config('pedimova.account_id', :id, true),
				       set_config('pedimova.account_name', :name, true)
				""", Object[].class)
			.setParameter("id", id)
			.setParameter("name", Objects.requireNonNullElse(name, ""))
			.getSingleResult();
	}

}
