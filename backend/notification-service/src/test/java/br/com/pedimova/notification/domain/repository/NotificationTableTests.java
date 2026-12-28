package br.com.pedimova.notification.domain.repository;

import java.util.UUID;

import br.com.pedimova.notification.PostgresTestConfiguration;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.postgresql.util.PSQLException;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.simple.JdbcClient;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatExceptionOfType;
import static org.assertj.core.api.Assertions.assertThatNoException;

/*
 * What the table refuses, whoever writes to it.
 */
@SpringBootTest
@Import(PostgresTestConfiguration.class)
class NotificationTableTests {

	private final UUID order = UUID.randomUUID();

	@Autowired
	private JdbcClient jdbc;

	@Test
	void keepsOneMailOfEachKindForAnOrder() {
		insert("'ORDER_PAID', 'SENT', 1, NULL");
		insert("'ORDER_SHIPPED', 'SENT', 1, NULL");

		refuses("notification_once", () -> insert("'ORDER_PAID', 'SENT', 1, NULL"));
	}

	@Test
	void refusesValuesThatDoNotAgree() {
		refuses("notification_kind_valid", () -> insert("'ORDER_LOST', 'SENT', 1, NULL"));
		refuses("notification_status_valid", () -> insert("'ORDER_PAID', 'LOST', 1, NULL"));
		refuses("notification_attempts_positive", () -> insert("'ORDER_PAID', 'SENT', 0, NULL"));
		refuses("notification_next_try_agrees", () -> insert("'ORDER_PAID', 'RETRYING', 1, NULL"));
		refuses("notification_next_try_agrees", () -> insert("'ORDER_PAID', 'SENT', 1, now()"));
	}

	@Test
	void neverChangesWhatWasSent() {
		insert("'ORDER_PAID', 'SENT', 2, NULL");

		refuses("notification_protected", () -> update("status = 'FAILED', attempts = 3"));
	}

	@ParameterizedTest
	@ValueSource(strings = { "attempts = 1", "kind = 'ORDER_SHIPPED'", "order_number = 7", "id = uuidv7()" })
	void neverRewritesAnAttempt(String change) {
		insert("'ORDER_PAID', 'RETRYING', 2, now()");

		refuses("notification_protected", () -> update(change));
		assertThatNoException().isThrownBy(() -> update("status = 'FAILED', attempts = 3, next_try_at = NULL"));
	}

	@Test
	void neverForgetsAMail() {
		insert("'ORDER_PAID', 'FAILED', 5, NULL");

		refuses("notification_protected",
				() -> this.jdbc.sql("DELETE FROM notification WHERE order_id = ?").param(this.order).update());
	}

	// No column of the table is for the name or the address of a person.
	@Test
	void keepsNothingOfTheCustomer() {
		assertThat(this.jdbc.sql("SELECT column_name FROM information_schema.columns WHERE table_name = 'notification'")
			.query(String.class)
			.list()).containsExactlyInAnyOrder("id", "order_id", "order_number", "kind", "status", "attempts",
					"next_try_at", "created_at", "updated_at");
	}

	private void insert(String values) {
		this.jdbc
			.sql("INSERT INTO notification (id, order_id, order_number, kind, status, attempts, next_try_at) "
					+ "VALUES (uuidv7(), ?, 1042, " + values + ")")
			.param(this.order)
			.update();
	}

	private void update(String change) {
		this.jdbc.sql("UPDATE notification SET " + change + " WHERE order_id = ?").param(this.order).update();
	}

	private static void refuses(String constraint, Runnable change) {
		assertThatExceptionOfType(DataAccessException.class).isThrownBy(change::run)
			.satisfies((ex) -> assertThat(ex.getMostSpecificCause()).isInstanceOfSatisfying(PSQLException.class,
					(cause) -> assertThat(cause.getServerErrorMessage().getConstraint()).isEqualTo(constraint)));
	}

}
