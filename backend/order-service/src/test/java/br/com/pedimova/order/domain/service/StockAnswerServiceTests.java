package br.com.pedimova.order.domain.service;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import br.com.pedimova.order.Orders;
import br.com.pedimova.order.PostgresTestConfiguration;
import br.com.pedimova.order.core.security.AccessProfile;
import br.com.pedimova.order.domain.exception.OutdatedVersionException;
import br.com.pedimova.order.domain.model.Account;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.RepeatedTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.support.TransactionTemplate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalStateException;

/*
 * What the answers of the stock do to an order (RN07, RN14, RN24), and the events the
 * orders send because of them. The commits are the subject, so nothing here runs in a
 * transaction of the test.
 */
@SpringBootTest
@Import(PostgresTestConfiguration.class)
class StockAnswerServiceTests {

	private static final Account ATTENDANT = new Account("someone", "Bruno Dias", AccessProfile.ATTENDANT);

	@Autowired
	private StockAnswerService answers;

	@Autowired
	private OrderCancellationService cancellations;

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
	void waitsForThePaymentOnceTheStockHoldsTheUnits() {
		long number = order("PENDING");

		this.answers.reserved(UUID.randomUUID(), idOf(number));

		assertThat(statusOf(number)).isEqualTo("AWAITING_PAYMENT");
		assertThat(history(number)).containsExactly("PENDING ORDERS", "AWAITING_PAYMENT INVENTORY");
		assertThat(events()).containsExactly("order.created " + number, "payment.requested " + number);
	}

	@Test
	void endsAnOrderTheStockCannotFill() {
		long number = order("PENDING");

		this.answers.rejected(UUID.randomUUID(), idOf(number));

		assertThat(statusOf(number)).isEqualTo("CANCELLED");
		assertThat(reasonOf(number)).isEqualTo("INSUFFICIENT_STOCK");
		assertThat(history(number)).containsExactly("PENDING ORDERS", "CANCELLED INVENTORY");
		assertThat(events()).containsExactly("order.created " + number, "order.cancelled " + number);
	}

	// RN24: too late, whatever the answer. The history has no line of it either.
	@ParameterizedTest
	@ValueSource(strings = { "AWAITING_PAYMENT", "PAID", "PICKING", "SHIPPED", "DELIVERED", "CANCELLED" })
	void changesNothingOfAnOrderThatWentOn(String status) {
		long number = order(status);
		List<String> before = history(number);

		this.answers.reserved(UUID.randomUUID(), idOf(number));
		this.answers.rejected(UUID.randomUUID(), idOf(number));

		assertThat(statusOf(number)).isEqualTo(status);
		assertThat(history(number)).isEqualTo(before);
	}

	// RN14: the id decides, even with an order that would still take the change.
	@Test
	void takesEachAnswerOnce() {
		UUID event = UUID.randomUUID();
		long first = order("PENDING");
		long second = order("PENDING");

		this.answers.reserved(event, idOf(first));
		this.answers.reserved(event, idOf(second));

		assertThat(statusOf(first)).isEqualTo("AWAITING_PAYMENT");
		assertThat(statusOf(second)).isEqualTo("PENDING");
	}

	// It is set aside for a person to look at, and not taken as done.
	@Test
	void doesNotTakeAnAnswerAboutAnOrderItDoesNotHave() {
		assertThatIllegalStateException().isThrownBy(() -> this.answers.reserved(UUID.randomUUID(), UUID.randomUUID()));

		assertThat(this.jdbc.sql("SELECT count(*) FROM processed_event").query(Integer.class).single()).isZero();
	}

	// The person cancels at the instant the stock answers. Whoever comes second
	// decides over what the first left: the person is told that the order went on,
	// or the answer finds it cancelled.
	@RepeatedTest(5)
	void settlesACancellationAndAnAnswerAtTheSameInstant() throws Exception {
		long number = order("PENDING");
		UUID id = idOf(number);
		CyclicBarrier together = new CyclicBarrier(2);

		Object cancellation;
		try (ExecutorService threads = Executors.newFixedThreadPool(2)) {
			Future<Object> person = threads
				.submit(after(together, () -> this.cancellations.cancel(number, 0, "Desistência", ATTENDANT)));
			Future<Object> stock = threads.submit(after(together, () -> {
				this.answers.reserved(UUID.randomUUID(), id);
				return "answer";
			}));
			cancellation = resultOf(person);
			assertThat(resultOf(stock)).isEqualTo("answer");
		}

		if (cancellation instanceof OutdatedVersionException) {
			assertThat(statusOf(number)).isEqualTo("AWAITING_PAYMENT");
			assertThat(events()).containsExactly("order.created " + number, "payment.requested " + number);
		}
		else {
			assertThat(cancellation).isNotInstanceOf(Throwable.class);
			assertThat(statusOf(number)).isEqualTo("CANCELLED");
			assertThat(events()).containsExactly("order.created " + number, "order.cancelled " + number);
		}
	}

	// RF19: the payments get what a charge needs, and the token does not stay behind.
	@Test
	void asksForThePaymentWithTheTokenOfTheCard() {
		long number = this.orders.byCard("card_1");

		this.answers.reserved(UUID.randomUUID(), idOf(number));

		assertThat(this.jdbc.sql("SELECT (order_state - 'id')::text FROM outbox_event WHERE type = 'payment.requested'")
			.query(String.class)
			.single())
			.isEqualTo("{\"number\": " + number
					+ ", \"cardToken\": \"card_1\", \"totalCents\": 200, \"paymentMethod\": \"CARD\"}");
		assertThat(this.jdbc.sql("SELECT count(card_token) FROM customer_order").query(Integer.class).single())
			.isZero();
	}

	// Created before there were payments: nobody could charge it.
	@Test
	void doesNotAskForThePaymentOfACardItDoesNotHave() {
		long number = this.orders.byCard(null);

		this.answers.reserved(UUID.randomUUID(), idOf(number));

		assertThat(statusOf(number)).isEqualTo("AWAITING_PAYMENT");
		assertThat(events()).containsExactly("order.created " + number);
	}

	// What goes out of here. Only the news that the customer is told say who that is, and
	// nothing more than the name and the e-mail.
	@Test
	void tellsTheOthersWhoTheCustomerIsOnlyWhereAnEmailIsDue() {
		order("DELIVERED");
		order("CANCELLED");

		assertThat(this.jdbc
			.sql("""
					SELECT DISTINCT type || ' ' || keys FROM outbox_event,
					    LATERAL (SELECT string_agg(key, ',' ORDER BY key) AS keys FROM jsonb_object_keys(order_state) AS key)
					""")
			.query(String.class)
			.list()).containsExactlyInAnyOrder("order.created id,items,number",
					"payment.requested cardToken,id,number,paymentMethod,totalCents",
					"order.paid cancellationReason,customer,id,items,number,totalCents,trackingCode",
					"order.shipped cancellationReason,customer,id,items,number,totalCents,trackingCode",
					"order.delivered cancellationReason,customer,id,items,number,totalCents,trackingCode",
					"order.cancelled cancellationReason,customer,id,items,number,paid,totalCents,trackingCode");
		assertThat(this.jdbc
			.sql("SELECT DISTINCT (order_state -> 'customer')::text FROM outbox_event WHERE type = 'order.paid'")
			.query(String.class)
			.single()).matches("\\{\"name\": \"Ana Lima\", \"email\": \"[^\"]+\"}");
		assertThat(
				this.jdbc.sql("SELECT order_state #>> '{items}' FROM outbox_event WHERE type = 'order.created' LIMIT 1")
					.query(String.class)
					.single())
			.matches("\\[\\{\"quantity\": 2, \"productId\": \"[0-9a-f-]{36}\"}]");
	}

	private long order(String status) {
		return this.orders.order(UUID.randomUUID(), "Ana Lima", 2, 100, status, Instant.now().minusSeconds(60));
	}

	private UUID idOf(long number) {
		return this.jdbc.sql("SELECT id FROM customer_order WHERE number = ?").param(number).query(UUID.class).single();
	}

	private String statusOf(long number) {
		return this.jdbc.sql("SELECT status FROM customer_order WHERE number = ?")
			.param(number)
			.query(String.class)
			.single();
	}

	private String reasonOf(long number) {
		return this.jdbc.sql("SELECT cancellation_reason FROM customer_order WHERE number = ?")
			.param(number)
			.query(String.class)
			.single();
	}

	private List<String> history(long number) {
		return this.jdbc.sql("""
				SELECT change.status || ' ' || change.area
				FROM order_history change JOIN customer_order o ON o.id = change.order_id
				WHERE o.number = ? ORDER BY change.position
				""").param(number).query(String.class).list();
	}

	private List<String> events() {
		return this.jdbc.sql("SELECT type || ' ' || (order_state ->> 'number') FROM outbox_event ORDER BY position")
			.query(String.class)
			.list();
	}

	private static Callable<Object> after(CyclicBarrier together, Callable<Object> action) {
		return () -> {
			together.await();
			return action.call();
		};
	}

	private static Object resultOf(Future<Object> future) throws InterruptedException {
		try {
			return future.get();
		}
		catch (ExecutionException ex) {
			return ex.getCause();
		}
	}

}
