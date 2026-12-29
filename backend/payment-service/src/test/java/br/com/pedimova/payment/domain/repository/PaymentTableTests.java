package br.com.pedimova.payment.domain.repository;

import java.time.Instant;
import java.util.UUID;

import br.com.pedimova.payment.Payments;
import br.com.pedimova.payment.PostgresTestConfiguration;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.support.TransactionTemplate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatExceptionOfType;

/*
 * The rules the tables keep by themselves, whoever writes to them.
 */
@SpringBootTest
@Import(PostgresTestConfiguration.class)
class PaymentTableTests {

	private static final Instant NOW = Instant.now().minusSeconds(60);

	@Autowired
	private JdbcClient jdbc;

	@Autowired
	private TransactionTemplate transaction;

	private Payments payments;

	@BeforeEach
	void connect() {
		this.payments = new Payments(this.jdbc, this.transaction);
	}

	@AfterEach
	void clean() {
		this.payments.removeAll();
	}

	// Money received ends approved or refunded, and a refund is the end (RN25).
	@ParameterizedTest
	@CsvSource({ "APPROVED,AWAITING_PAYMENT", "APPROVED,CANCELLED", "APPROVED,EXPIRED", "DECLINED,APPROVED",
			"DECLINED,REFUNDED", "EXPIRED,APPROVED", "CANCELLED,APPROVED", "REFUNDED,APPROVED",
			"AWAITING_PAYMENT,REFUNDED" })
	void refusesAStepThatTheFlowDoesNotHave(String from, String to) {
		UUID payment = this.payments.payment(1001, "PIX", 100, from, NOW);

		assertThatExceptionOfType(DataAccessException.class)
			.isThrownBy(() -> this.jdbc.sql("UPDATE payment SET status = ? WHERE id = ?").params(to, payment).update())
			.withStackTraceContaining("a payment does not go to");
	}

	@Test
	void hasOnePaymentForEachOrder() {
		UUID payment = this.payments.payment(1001, "PIX", 100, "AWAITING_PROVIDER", NOW);

		assertThatExceptionOfType(DataAccessException.class).isThrownBy(() -> this.jdbc.sql("""
				INSERT INTO payment (id, order_id, order_number, method, amount_cents, status, created_at, updated_at)
				SELECT gen_random_uuid(), order_id, 1002, method, amount_cents, status, created_at, updated_at
				FROM payment WHERE id = ?
				""").param(payment).update()).withStackTraceContaining("payment_order_unique");
	}

	@ParameterizedTest
	@ValueSource(strings = { "amount_cents = 1", "order_number = 7", "method = 'CARD'", "order_id = gen_random_uuid()",
			"lab_session = 'lab-7f3kq2m5xw4tb6ha'" })
	void neverChangesWhatIsCharged(String change) {
		this.payments.payment(1001, "PIX", 100, "AWAITING_PROVIDER", NOW);

		assertThatExceptionOfType(DataAccessException.class)
			.isThrownBy(() -> this.jdbc.sql("UPDATE payment SET " + change).update());
	}

	// A card waits with its token only until it is charged.
	@Test
	void keepsNoTokenAfterTheAnswer() {
		this.payments.payment(1001, "CARD", 100, "APPROVED", NOW);

		assertThatExceptionOfType(DataAccessException.class)
			.isThrownBy(() -> this.jdbc.sql("UPDATE payment SET card_token = 'card_1'").update())
			.withStackTraceContaining("payment_card_token_in_use");
	}

	@Test
	void countsATransactionOnceWhoeverWritesIt() {
		UUID payment = this.payments.payment(1001, "PIX", 100, "APPROVED", NOW);
		String confirmation = "INSERT INTO payment_confirmation VALUES (?, ?, now(), 'tx_1', 'APPROVED', ?)";
		this.jdbc.sql(confirmation).params(payment, 0, "PROCESSED").update();
		this.jdbc.sql(confirmation).params(payment, 1, "DUPLICATE_IGNORED").update();

		assertThatExceptionOfType(DataAccessException.class)
			.isThrownBy(() -> this.jdbc.sql(confirmation).params(payment, 2, "LATE_REFUNDED").update())
			.withStackTraceContaining("payment_confirmation_counts_once");
	}

	@ParameterizedTest
	@ValueSource(strings = { "DELETE FROM payment", "TRUNCATE payment CASCADE", "DELETE FROM payment_confirmation",
			"UPDATE payment_confirmation SET outcome = 'PROCESSED'", "DELETE FROM payment_attempt",
			"TRUNCATE payment_attempt" })
	void erasesNothing(String change) {
		UUID payment = this.payments.payment(1001, "PIX", 100, "APPROVED", NOW);
		this.jdbc.sql("INSERT INTO payment_confirmation VALUES (?, 0, now(), 'tx_1', 'APPROVED', 'LATE_REFUNDED')")
			.param(payment)
			.update();
		this.jdbc.sql("INSERT INTO payment_attempt VALUES (?, 0, now(), 'CREATED', 1)").param(payment).update();

		assertThatExceptionOfType(DataAccessException.class).isThrownBy(() -> this.jdbc.sql(change).update())
			.withStackTraceContaining("is not allowed");
	}

	// Nothing in it lets anyone pay, or says with which card.
	@Test
	void tellsTheOthersOnlyWhatTheyNeed() {
		UUID payment = this.payments.payment(1001, "PIX", 100, "DECLINED", NOW);

		assertThat(this.jdbc.sql("SELECT type || ' ' || (payment_state - 'orderId')::text FROM outbox_event")
			.query(String.class)
			.list())
			.containsExactly("payment.declined {\"id\": \"" + payment + "\", \"late\": null, \"amountCents\": 100, "
					+ "\"orderNumber\": 1001, \"declineReason\": \"REFUSED\"}");
	}

}
