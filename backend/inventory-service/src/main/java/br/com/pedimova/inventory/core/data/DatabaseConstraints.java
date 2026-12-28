package br.com.pedimova.inventory.core.data;

import org.hibernate.exception.ConstraintViolationException;

import org.springframework.dao.DataIntegrityViolationException;

/**
 * Reads which constraint of the database refused a write. The constraints have names
 * (stock_movement_idempotency_key_unique), so a service can turn the one it expects into
 * an answer and let any other one go on as an unexpected error.
 */
public final class DatabaseConstraints {

	private DatabaseConstraints() {
	}

	/** The write was refused by the constraint with this name. */
	public static boolean violated(DataIntegrityViolationException ex, String constraint) {
		return ex.getCause() instanceof ConstraintViolationException violation
				&& constraint.equals(violation.getConstraintName());
	}

}
