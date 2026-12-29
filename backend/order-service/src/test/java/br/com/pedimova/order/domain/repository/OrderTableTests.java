package br.com.pedimova.order.domain.repository;

import java.time.Instant;
import java.util.UUID;

import br.com.pedimova.order.Orders;
import br.com.pedimova.order.PostgresTestConfiguration;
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
import static org.assertj.core.api.Assertions.assertThatNoException;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/*
 * The rules the tables keep whoever writes them: the flow of the statuses (RN16), the
 * sums (RN04), and what never changes (RN03). Some of them are checked in the commit, so
 * nothing here runs in a transaction of the test.
 */
@SpringBootTest
@Import(PostgresTestConfiguration.class)
class OrderTableTests {

	@Autowired
	private JdbcClient jdbc;

	@Autowired
	private TransactionTemplate transaction;

	private Orders orders;

	@BeforeEach
	void setUp() {
		this.orders = new Orders(this.jdbc, this.transaction);
	}

	@AfterEach
	void removeTheOrders() {
		this.orders.removeAll();
	}

	@Test
	void numbersTheOrdersInSequence() {
		long first = order("PENDING");

		assertThat(first).isGreaterThan(1000);
		assertThat(order("PENDING")).isEqualTo(first + 1);
	}

	@ParameterizedTest
	@CsvSource({ "PENDING,AWAITING_PAYMENT", "AWAITING_PAYMENT,PAID", "PAID,PICKING", "PICKING,SHIPPED",
			"SHIPPED,DELIVERED", "PENDING,CANCELLED", "AWAITING_PAYMENT,CANCELLED", "PAID,CANCELLED",
			"PICKING,CANCELLED" })
	void takesTheStepsOfTheFlow(String from, String to) {
		long number = order(from);

		assertThatNoException().isThrownBy(() -> change(number, to));
	}

	// Every other pair: back, forward by two, and out of an end.
	@ParameterizedTest
	@CsvSource({ "PENDING,PAID", "PENDING,PICKING", "PENDING,SHIPPED", "PENDING,DELIVERED", "AWAITING_PAYMENT,PENDING",
			"AWAITING_PAYMENT,PICKING", "AWAITING_PAYMENT,SHIPPED", "AWAITING_PAYMENT,DELIVERED", "PAID,PENDING",
			"PAID,AWAITING_PAYMENT", "PAID,SHIPPED", "PAID,DELIVERED", "PICKING,PENDING", "PICKING,AWAITING_PAYMENT",
			"PICKING,PAID", "PICKING,DELIVERED", "SHIPPED,PENDING", "SHIPPED,AWAITING_PAYMENT", "SHIPPED,PAID",
			"SHIPPED,PICKING", "SHIPPED,CANCELLED", "DELIVERED,PENDING", "DELIVERED,AWAITING_PAYMENT", "DELIVERED,PAID",
			"DELIVERED,PICKING", "DELIVERED,SHIPPED", "DELIVERED,CANCELLED", "CANCELLED,PENDING",
			"CANCELLED,AWAITING_PAYMENT", "CANCELLED,PAID", "CANCELLED,PICKING", "CANCELLED,SHIPPED",
			"CANCELLED,DELIVERED" })
	void refusesEveryOtherStep(String from, String to) {
		long number = order(from);

		assertRefused(() -> change(number, to), "customer_order_transition_valid");
	}

	@Test
	void startsEveryOrderPending() {
		assertRefused(() -> insert("PAID", 1, 100), "customer_order_transition_valid");
	}

	@Test
	void keepsTheReasonOfACancellationAndOnlyOfOne() {
		long number = order("PENDING");

		assertRefused(() -> update("status = 'CANCELLED'", number), "customer_order_cancelled_with_reason");
		assertRefused(() -> update("cancellation_reason = 'USER_REQUEST'", number),
				"customer_order_cancelled_with_reason");
	}

	// RN16: a status that nobody recorded does not get past the commit.
	@Test
	void refusesAStatusThatIsNotInTheHistory() {
		long number = order("PENDING");

		assertRefused(() -> update("status = 'AWAITING_PAYMENT'", number), "customer_order_history_complete");
		assertRefused(() -> history(number, "PAID"), "customer_order_history_complete");
	}

	// RN04 and RN01: the sums are those of the items, and there is at least one.
	@Test
	void refusesAnOrderThatDoesNotAddUp() {
		assertRefused(() -> insert("PENDING", 2, 100), "customer_order_adds_up");
		assertRefused(() -> insert("PENDING", 1, 99), "customer_order_adds_up");
		assertRefused(() -> this.jdbc.sql("""
				INSERT INTO customer_order (id, customer_id, customer_name, customer_email, payment_method,
				    item_count, total_cents, idempotency_key, created_by)
				VALUES (gen_random_uuid(), gen_random_uuid(), 'Ana', 'ana@example.com', 'PIX', 1, 0,
				    gen_random_uuid(), 'someone')
				""").update(), "customer_order_adds_up");
	}

	@Test
	void takesNoItemIntoAnOrderThatIsDone() {
		long number = order("PENDING");

		assertRefused(() -> this.jdbc.sql("""
				INSERT INTO order_item (order_id, line, product_id, sku, product_name, quantity, unit_price_cents)
				SELECT id, 1, gen_random_uuid(), 'ESC-010', 'Caderno', 1, 0 FROM customer_order WHERE number = ?
				""").param(number).update(), "customer_order_adds_up");
	}

	// RN03 and RN16: what the order copied and what happened to it stay as they were.
	@ParameterizedTest
	@ValueSource(strings = { "UPDATE order_item SET unit_price_cents = 1", "UPDATE order_item SET sku = 'X'",
			"DELETE FROM order_item", "TRUNCATE order_item" })
	void neverChangesTheItems(String statement) {
		order("PENDING");

		assertRefused(() -> this.jdbc.sql(statement).update(), "order_item_protected");
	}

	@ParameterizedTest
	@ValueSource(strings = { "UPDATE order_history SET area = 'PAYMENTS'", "DELETE FROM order_history",
			"TRUNCATE order_history" })
	void neverChangesTheHistory(String statement) {
		order("PENDING");

		assertRefused(() -> this.jdbc.sql(statement).update(), "order_history_protected");
	}

	@ParameterizedTest
	@ValueSource(
			strings = { "UPDATE customer_order SET customer_name = 'X'", "UPDATE customer_order SET total_cents = 1",
					"UPDATE customer_order SET payment_method = 'CARD'", "UPDATE customer_order SET created_by = 'X'",
					"UPDATE customer_order SET idempotency_key = gen_random_uuid()",
					"UPDATE customer_order SET lab_session = 'lab-7f3kq2m5xw4tb6ha'", "DELETE FROM customer_order",
					"TRUNCATE customer_order CASCADE" })
	void neverRewritesOrDeletesAnOrder(String statement) {
		order("PENDING");

		assertThatThrownBy(() -> this.jdbc.sql(statement).update()).isInstanceOf(DataAccessException.class)
			.rootCause()
			.hasMessageContaining("is not allowed");
	}

	// RN22 and RN25: money goes back once, all of it, and only from an order that ended.
	@Test
	void givesTheMoneyBackOnce() {
		String refund = "refunded_at = now(), refund_late = false, refunded_cents = ";
		assertRefused(() -> update(refund + 100, order("PAID")), "customer_order_refund_valid");
		long number = order("CANCELLED");
		assertRefused(() -> update(refund + 99, number), "customer_order_refund_valid");
		assertRefused(() -> update("refunded_at = now()", number), "customer_order_refund_whole");

		update(refund + 100, number);

		assertRefused(() -> update("refunded_at = now() + interval '1 day'", number), "customer_order_protected");
		assertRefused(() -> update("refunded_at = NULL, refund_late = NULL, refunded_cents = NULL", number),
				"customer_order_protected");
	}

	// RF15: the tracking code comes with the shipping, and stays as it came.
	@Test
	void keepsTheTrackingCodeOfTheShipping() {
		assertRefused(() -> update("tracking_code = 'AA123456789BR'", order("PICKING")), "customer_order_protected");
		long number = order("PICKING");
		assertRefused(() -> ship(number, "AA 123"), "customer_order_tracking_code_valid");
		assertRefused(() -> ship(number, "A".repeat(41)), "customer_order_tracking_code_valid");

		ship(number, "AA123456789BR");

		assertRefused(() -> update("tracking_code = 'BB987654321BR'", number), "customer_order_protected");
		assertRefused(() -> update("tracking_code = NULL", number), "customer_order_protected");
		assertThatNoException().isThrownBy(() -> change(number, "DELIVERED"));
	}

	// The token of a card is only of an order by card, and only until the charge.
	@Test
	void keepsATokenOnlyWhileItWaits() {
		assertRefused(() -> update("card_token = 'card_1'", order("PENDING")), "customer_order_card_token_waits");
		assertRefused(() -> change(this.orders.byCard("card_1"), "AWAITING_PAYMENT"),
				"customer_order_card_token_waits");
	}

	private long order(String status) {
		return this.orders.order(UUID.randomUUID(), "Ana", 1, 100, status, Instant.now().minusSeconds(60));
	}

	// The order and its one item of 100 cents, with these sums.
	private void insert(String status, int itemCount, long totalCents) {
		this.transaction.executeWithoutResult((transactionStatus) -> {
			UUID id = UUID.randomUUID();
			this.jdbc
				.sql("""
						INSERT INTO customer_order (id, customer_id, customer_name, customer_email, payment_method, status,
						    item_count, total_cents, idempotency_key, created_by)
						VALUES (?, gen_random_uuid(), 'Ana', 'ana@example.com', 'PIX', ?, ?, ?, gen_random_uuid(), 'someone')
						""")
				.params(id, status, itemCount, totalCents)
				.update();
			this.jdbc.sql("""
					INSERT INTO order_item (order_id, line, product_id, sku, product_name, quantity, unit_price_cents)
					VALUES (?, 0, gen_random_uuid(), 'ESC-010', 'Caderno', 1, 100)
					""").param(id).update();
			this.jdbc.sql("INSERT INTO order_history (order_id, status, area) VALUES (?, ?, 'ORDERS')")
				.params(id, status)
				.update();
		});
	}

	private void ship(long number, String trackingCode) {
		this.transaction.executeWithoutResult((transactionStatus) -> {
			this.jdbc.sql("UPDATE customer_order SET status = 'SHIPPED', tracking_code = ? WHERE number = ?")
				.params(trackingCode, number)
				.update();
			history(number, "SHIPPED");
		});
	}

	private void change(long number, String status) {
		String reason = "CANCELLED".equals(status) ? "'USER_REQUEST'" : "NULL";
		this.transaction.executeWithoutResult((transactionStatus) -> {
			this.jdbc.sql("UPDATE customer_order SET status = ?, cancellation_reason = " + reason + " WHERE number = ?")
				.params(status, number)
				.update();
			history(number, status);
		});
	}

	private void history(long number, String status) {
		this.jdbc.sql("""
				INSERT INTO order_history (order_id, status, area)
				SELECT id, ?, 'ORDERS' FROM customer_order WHERE number = ?
				""").params(status, number).update();
	}

	private void update(String change, long number) {
		this.jdbc.sql("UPDATE customer_order SET " + change + " WHERE number = ?").param(number).update();
	}

	private static void assertRefused(org.assertj.core.api.ThrowableAssert.ThrowingCallable write, String constraint) {
		assertThatThrownBy(write).rootCause()
			.isInstanceOfSatisfying(org.postgresql.util.PSQLException.class,
					(refusal) -> assertThat(refusal.getServerErrorMessage().getConstraint()).isEqualTo(constraint));
	}

}
