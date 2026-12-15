package br.com.pedimova.masterdata.core.data;

import org.hibernate.dialect.PostgreSQLDialect;
import org.hibernate.engine.jdbc.dialect.spi.DialectResolutionInfo;

/**
 * PostgreSQL as Hibernate knows it, but for one thing: an update does not read back with
 * RETURNING the values the database generates, such as updated_at. When another request
 * changed the version in between, the update matches no row; with RETURNING, Hibernate
 * 7.4 takes that as values missing and fails with an unexpected error. Without it,
 * Hibernate counts the rows, reports the stale version as an optimistic lock failure,
 * which the API answers with 409, and reads updated_at with a select.
 */
public class PostgreSQLDialectWithoutUpdateReturning extends PostgreSQLDialect {

	public PostgreSQLDialectWithoutUpdateReturning() {
	}

	// The version of the server the service connects to, as Hibernate detects
	// it, so that nothing else changes from the dialect it would pick itself.
	public PostgreSQLDialectWithoutUpdateReturning(DialectResolutionInfo info) {
		super(info);
	}

	@Override
	public boolean supportsUpdateReturning() {
		return false;
	}

}
