package br.com.pedimova.order.domain.service;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import br.com.pedimova.order.Orders;
import br.com.pedimova.order.PostgresTestConfiguration;
import br.com.pedimova.order.core.security.AccessProfile;
import br.com.pedimova.order.domain.exception.OutdatedVersionException;
import br.com.pedimova.order.domain.model.Account;
import br.com.pedimova.order.domain.model.CancellationReason;
import br.com.pedimova.order.domain.model.Refund;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.RepeatedTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.junit.jupiter.params.provider.ValueSource;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.support.TransactionTemplate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalStateException;

/*
 * What the payments tell, and what an order does with it, in whatever moment it comes.
 */
@SpringBootTest
@Import(PostgresTestConfiguration.class)
class PaymentAnswerServiceTests {

	private static final Account ATTENDANT = new Account("someone", "Bruno Dias", AccessProfile.ATTENDANT);

	private static final Refund REFUND = new Refund(Instant.parse("2026-12-28T12:00:00Z"), 200L, false);

	@Autowired
	private PaymentAnswerService answers;

	@Autowired
	private OrderCancellationService cancellations;

	@Autowired
	private OrderService orderService;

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
	void takesAnOrderAsPaid() {
		long number = order("AWAITING_PAYMENT");

		this.answers.approved(UUID.randomUUID(), idOf(number));

		assertThat(statusOf(number)).isEqualTo("PAID");
		assertThat(lastOf(number)).isEqualTo("PAID PAYMENTS");
		assertThat(events()).last().isEqualTo("order.paid");
		assertThat(events()).doesNotContain("order.cancelled");
	}

	// RN10, RN11 and RN20: the stock hears of it, and gives the units back.
	@ParameterizedTest
	@EnumSource(names = { "PAYMENT_DECLINED", "PAYMENT_EXPIRED", "PROVIDER_UNAVAILABLE" })
	void endsAnOrderThatWasNotPaid(CancellationReason reason) {
		long number = order("AWAITING_PAYMENT");

		this.answers.notPaid(UUID.randomUUID(), idOf(number), reason);

		assertThat(statusOf(number)).isEqualTo("CANCELLED");
		assertThat(this.orderService.findOrFail(number).getCancellationReason()).isEqualTo(reason);
		assertThat(lastOf(number)).isEqualTo("CANCELLED PAYMENTS");
		assertThat(events()).last().isEqualTo("order.cancelled");
	}

	// RN22 and RN24: whatever comes for an order that went on leaves it as it is.
	@ParameterizedTest
	@ValueSource(strings = { "PENDING", "PAID", "PICKING", "SHIPPED", "DELIVERED", "CANCELLED" })
	void changesNothingOfAnOrderThatDoesNotWait(String status) {
		long number = order(status);
		String before = lastOf(number);

		this.answers.approved(UUID.randomUUID(), idOf(number));
		this.answers.notPaid(UUID.randomUUID(), idOf(number), CancellationReason.PAYMENT_EXPIRED);

		assertThat(statusOf(number)).isEqualTo(status);
		assertThat(lastOf(number)).isEqualTo(before);
	}

	// The screen that follows the order sees it by the version.
	@Test
	void writesDownWhatWentBack() {
		long number = order("CANCELLED");
		long version = this.orderService.findOrFail(number).getVersion();

		this.answers.refunded(UUID.randomUUID(), idOf(number), REFUND);

		assertThat(this.orderService.findOrFail(number)).satisfies((order) -> {
			assertThat(order.getRefund()).isEqualTo(REFUND);
			assertThat(order.getVersion()).isEqualTo(version + 1);
			assertThat(order.getStatus().name()).isEqualTo("CANCELLED");
		});
		assertThat(lastOf(number)).isEqualTo("CANCELLED ORDERS");
	}

	// RN25: even if the payments said it twice.
	@Test
	void writesTheRefundOnce() {
		long number = order("CANCELLED");
		this.answers.refunded(UUID.randomUUID(), idOf(number), REFUND);

		this.answers.refunded(UUID.randomUUID(), idOf(number),
				new Refund(Instant.parse("2026-12-29T12:00:00Z"), 200L, true));

		assertThat(this.orderService.findOrFail(number).getRefund()).isEqualTo(REFUND);
	}

	// Money that went back from an order that goes on is a mistake for a person to see.
	@Test
	void doesNotTakeARefundOfAnOrderThatGoesOn() {
		long number = order("PAID");

		assertThatIllegalStateException()
			.isThrownBy(() -> this.answers.refunded(UUID.randomUUID(), idOf(number), REFUND));

		assertThat(this.jdbc.sql("SELECT count(*) FROM processed_event").query(Integer.class).single()).isZero();
	}

	// RN14: the id decides, even with an order that would still take the change.
	@Test
	void takesEachAnswerOnce() {
		UUID event = UUID.randomUUID();
		long first = order("AWAITING_PAYMENT");
		long second = order("AWAITING_PAYMENT");

		this.answers.approved(event, idOf(first));
		this.answers.approved(event, idOf(second));

		assertThat(statusOf(first)).isEqualTo("PAID");
		assertThat(statusOf(second)).isEqualTo("AWAITING_PAYMENT");
	}

	@Test
	void doesNotTakeAnAnswerAboutAnOrderItDoesNotHave() {
		assertThatIllegalStateException().isThrownBy(() -> this.answers.approved(UUID.randomUUID(), UUID.randomUUID()));

		assertThat(this.jdbc.sql("SELECT count(*) FROM processed_event").query(Integer.class).single()).isZero();
	}

	// The customer pays at the instant a person cancels. Either the person is told that
	// the order went on, or the order ends and the payments hear that it was not paid,
	// and give back what came.
	@RepeatedTest(5)
	void settlesACancellationAndAPaymentAtTheSameInstant() throws Exception {
		long number = order("AWAITING_PAYMENT");
		UUID id = idOf(number);
		long version = this.orderService.findOrFail(number).getVersion();
		CyclicBarrier together = new CyclicBarrier(2);

		boolean cancelled;
		try (ExecutorService threads = Executors.newFixedThreadPool(2)) {
			Future<Boolean> person = threads.submit(() -> {
				together.await();
				try {
					this.cancellations.cancel(number, version, "Desistência", ATTENDANT);
					return true;
				}
				catch (OutdatedVersionException ex) {
					return false;
				}
			});
			Future<Object> payment = threads.submit(() -> {
				together.await();
				this.answers.approved(UUID.randomUUID(), id);
				return null;
			});
			cancelled = person.get();
			payment.get();
		}

		assertThat(statusOf(number)).isEqualTo(cancelled ? "CANCELLED" : "PAID");
		assertThat(this.jdbc.sql("SELECT order_state ->> 'paid' FROM outbox_event WHERE type = 'order.cancelled'")
			.query(String.class)
			.list()).isEqualTo(cancelled ? List.of("false") : List.of());
	}

	private long order(String status) {
		return this.orders.order(UUID.randomUUID(), "Ana Lima", 2, 100, status, Instant.now().minusSeconds(60));
	}

	private UUID idOf(long number) {
		return this.jdbc.sql("SELECT id FROM customer_order WHERE number = ?").param(number).query(UUID.class).single();
	}

	private String statusOf(long number) {
		return this.orderService.findOrFail(number).getStatus().name();
	}

	private String lastOf(long number) {
		return this.orderService.findOrFail(number)
			.getHistory()
			.stream()
			.map((change) -> change.getStatus() + " " + change.getArea())
			.reduce((first, second) -> second)
			.orElseThrow();
	}

	private List<String> events() {
		return this.jdbc.sql("SELECT type FROM outbox_event ORDER BY position").query(String.class).list();
	}

}
