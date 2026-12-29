package br.com.pedimova.ops.domain.repository;

import java.util.UUID;

import br.com.pedimova.ops.PostgresTestConfiguration;
import org.assertj.core.api.ThrowableAssert.ThrowingCallable;
import org.junit.jupiter.api.Test;
import org.postgresql.util.PSQLException;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.simple.JdbcClient;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatNoException;
import static org.assertj.core.api.Assertions.assertThatExceptionOfType;

/*
 * What the tables refuse, whoever writes to them.
 */
@SpringBootTest
@Import(PostgresTestConfiguration.class)
class TrailTableTests {

	private final UUID event = UUID.randomUUID();

	@Autowired
	private JdbcClient jdbc;

	@Test
	void neverRewritesNorForgetsAnEvent() {
		event("'ORDER_PAID', NULL");

		refuses("event_protected", () -> sql("UPDATE event SET order_number = 7 WHERE id = ?"));
		refuses("event_protected", () -> sql("DELETE FROM event WHERE id = ?"));
	}

	@Test
	void refusesAnEventThatIsNone() {
		refuses("event_type_valid", () -> event("'ORDER_PAINTED', NULL"));
		refuses("event_trace_id_valid", () -> event("'ORDER_PAID', 'not a trace'"));
	}

	@Test
	void refusesADeliveryThatDoesNotAgree() {
		refuses("delivery_status_valid", () -> delivery("'LOST', NULL, NULL, NULL, NULL, NULL"));
		refuses("delivery_attempts_positive", () -> delivery("'RETRYING', 0, NULL, NULL, NULL, NULL"));
		refuses("delivery_next_try_of_a_retry", () -> delivery("'PROCESSED', 1, now(), NULL, NULL, NULL"));
		refuses("delivery_decision_complete", () -> delivery("'RETRYING', 1, NULL, NULL, 'Ana', NULL"));
		refuses("delivery_discarded_by_someone", () -> delivery("'DISCARDED', NULL, NULL, NULL, NULL, NULL"));
	}

	// The text of an error may have the address of a customer.
	@Test
	void takesAReasonOnlyAsACode() {
		refuses("delivery_reason_valid", () -> delivery("'DEAD', 5, NULL, 'Invalid Addresses', NULL, NULL"));
		refuses("delivery_reason_valid", () -> delivery("'DEAD', 5, NULL, 'ana@example.com', NULL, NULL"));
	}

	@Test
	void neverForgetsADelivery() {
		delivery("'DEAD', 5, NULL, 'MailNotSentException', NULL, NULL");

		refuses("delivery_protected", () -> sql("DELETE FROM delivery WHERE event_id = ?"));
	}

	// No column is for the name or the address of a customer; decided_by is of who works
	// here.
	@Test
	void keepsNothingOfTheCustomer() {
		assertThat(this.jdbc.sql("""
				SELECT column_name FROM information_schema.columns WHERE table_name IN ('event', 'delivery')
				""").query(String.class).list()).containsExactlyInAnyOrder("id", "type", "order_number", "occurred_at",
				"trace_id", "content", "recorded_at", "event_id", "queue", "status", "attempts", "next_try_at",
				"reason", "updated_at", "decided_by", "decided_at");
	}

	private void event(String values) {
		sql("INSERT INTO event (id, occurred_at, content, type, trace_id) VALUES (?, now(), '{}', " + values + ")");
	}

	private void delivery(String values) {
		sql("INSERT INTO delivery (event_id, queue, updated_at, status, attempts, next_try_at, reason, decided_by, "
				+ "decided_at) VALUES (?, 'inventory.orders', now(), " + values + ")");
	}

	private void sql(String statement) {
		this.jdbc.sql(statement).param(this.event).update();
	}

	private static void refuses(String constraint, Runnable change) {
		assertThatExceptionOfType(DataAccessException.class).isThrownBy(change::run)
			.satisfies((ex) -> assertThat(ex.getMostSpecificCause()).isInstanceOfSatisfying(PSQLException.class,
					(cause) -> assertThat(cause.getServerErrorMessage().getConstraint()).isEqualTo(constraint)));
	}

}
