package br.com.pedimova.order.api.controller;

import java.net.URI;
import java.time.Instant;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import br.com.pedimova.order.Orders;
import br.com.pedimova.order.PostgresTestConfiguration;
import br.com.pedimova.order.SecurityTestConfiguration;
import br.com.pedimova.order.domain.model.OrderStatus;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.junit.jupiter.params.provider.ValueSource;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.json.JsonCompareMode;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import org.springframework.transaction.support.TransactionTemplate;

import static org.assertj.core.api.Assertions.assertThat;

/*
 * The numbers of the panel (RF26, T03) and of a customer (T07, T08).
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({ PostgresTestConfiguration.class, SecurityTestConfiguration.class })
class OrderIndicatorsTests {

	private static final Instant NOON = Instant.parse("2026-12-10T15:00:00Z");

	private static final UUID ANA = UUID.randomUUID();

	private static final UUID BRUNO = UUID.randomUUID();

	@Autowired
	private MockMvcTester mvc;

	@Autowired
	private JdbcClient jdbc;

	@Autowired
	private TransactionTemplate transaction;

	private Orders orders;

	@BeforeEach
	void noOrders() {
		this.orders = new Orders(this.jdbc, this.transaction);
	}

	@AfterEach
	void removeTheOrders() {
		this.orders.removeAll();
	}

	@Test
	void addsUpTheOrdersOfThePeriod() {
		order(ANA, 1000, "PENDING", NOON);
		order(ANA, 2000, "AWAITING_PAYMENT", NOON);
		order(BRUNO, 2500, "AWAITING_PAYMENT", NOON);
		order(ANA, 10_000, "PAID", NOON);
		order(ANA, 20_000, "PICKING", NOON);
		order(BRUNO, 30_000, "SHIPPED", NOON);
		order(BRUNO, 40_001, "DELIVERED", NOON);
		order(BRUNO, 99_999, "CANCELLED", NOON);

		// 100,001 cents in 4 orders: the average goes to the nearest cent.
		assertThat(indicators("")).hasStatusOk().bodyJson().isEqualTo("""
				{
				  "createdOrders": 8,
				  "paidOrders": 4,
				  "paidCents": 100001,
				  "averageTicketCents": 25000,
				  "byStatus": [
				    { "status": "PENDING", "orders": 1 },
				    { "status": "AWAITING_PAYMENT", "orders": 2 },
				    { "status": "PAID", "orders": 1 },
				    { "status": "PICKING", "orders": 1 },
				    { "status": "SHIPPED", "orders": 1 },
				    { "status": "DELIVERED", "orders": 1 },
				    { "status": "CANCELLED", "orders": 1 }
				  ]
				}
				""", JsonCompareMode.STRICT);
	}

	// With nothing sold there is no average: zero would be a price.
	@Test
	void hasNoAverageWithoutAPaidOrder() {
		assertThat(indicators("")).bodyJson().isLenientlyEqualTo("""
				{ "createdOrders": 0, "paidOrders": 0, "paidCents": 0, "averageTicketCents": null }
				""");

		order(ANA, 2000, "AWAITING_PAYMENT", NOON);
		order(ANA, 2000, "CANCELLED", NOON);

		assertThat(indicators("")).bodyJson().isLenientlyEqualTo("""
				{ "createdOrders": 2, "paidOrders": 0, "paidCents": 0, "averageTicketCents": null }
				""");
	}

	@Test
	void roundsTheAverageToTheNearestCent() {
		order(ANA, 100, "PAID", NOON);
		order(ANA, 101, "PAID", NOON);
		assertThat(indicators("")).bodyJson().extractingPath("$.averageTicketCents").isEqualTo(101);

		order(ANA, 101, "PAID", NOON);
		assertThat(indicators("")).bodyJson().extractingPath("$.averageTicketCents").isEqualTo(101);

		order(ANA, 100, "PAID", NOON);
		order(ANA, 100, "PAID", NOON);
		assertThat(indicators("")).bodyJson().extractingPath("$.averageTicketCents").isEqualTo(100);
	}

	// The money of an order leaves the revenue when the order is cancelled, since it goes
	// back to the customer.
	@Test
	void takesARefundedOrderOutOfTheRevenue() {
		long number = order(ANA, 5000, "PAID", NOON);
		assertThat(indicators("")).bodyJson().extractingPath("$.paidCents").isEqualTo(5000);

		this.transaction.executeWithoutResult((status) -> {
			this.jdbc
				.sql("UPDATE customer_order SET status = 'CANCELLED', cancellation_reason = 'USER_REQUEST' "
						+ "WHERE number = ?")
				.param(number)
				.update();
			this.jdbc
				.sql("INSERT INTO order_history (order_id, status, area) "
						+ "SELECT id, 'CANCELLED', 'ORDERS' FROM customer_order WHERE number = ?")
				.param(number)
				.update();
		});

		assertThat(indicators("")).bodyJson().isLenientlyEqualTo("""
				{ "createdOrders": 1, "paidOrders": 0, "paidCents": 0 }
				""");
	}

	// The first moment counts and the last does not: one period follows the other, and no
	// order is in two of them.
	@Test
	void countsThePeriodAndTheCustomer() {
		order(ANA, 100, "PAID", Instant.parse("2026-12-10T02:59:59Z"));
		order(ANA, 1000, "PAID", Instant.parse("2026-12-10T03:00:00Z"));
		order(BRUNO, 10_000, "PAID", Instant.parse("2026-12-11T02:59:59Z"));
		order(BRUNO, 100_000, "PAID", Instant.parse("2026-12-11T03:00:00Z"));

		assertThat(indicators("createdFrom=2026-12-10T00:00:00-03:00&createdBefore=2026-12-11T00:00:00-03:00"))
			.bodyJson()
			.isLenientlyEqualTo("""
					{ "createdOrders": 2, "paidCents": 11000 }
					""");
		assertThat(indicators("customerId=" + ANA)).bodyJson().isLenientlyEqualTo("""
				{ "createdOrders": 2, "paidCents": 1100 }
				""");
		assertThat(indicators("customerId=" + ANA + "&createdFrom=2026-12-10T03:00:00Z")).bodyJson()
			.isLenientlyEqualTo("""
					{ "createdOrders": 1, "paidCents": 1000 }
					""");
		assertThat(indicators("customerId=" + UUID.randomUUID())).bodyJson().isLenientlyEqualTo("""
				{ "createdOrders": 0, "paidCents": 0 }
				""");
	}

	// Each bar of the panel opens the list of its orders: they have to be as many.
	@ParameterizedTest
	@EnumSource(OrderStatus.class)
	void countsWhatTheListShows(OrderStatus status) {
		for (OrderStatus each : OrderStatus.values()) {
			for (int copy = 0; copy <= each.ordinal(); copy++) {
				order(ANA, 100, each.name(), NOON.plusSeconds(copy));
			}
			order(ANA, 100, each.name(), NOON.minusSeconds(1));
		}
		String period = "createdFrom=" + NOON + "&createdBefore=" + NOON.plusSeconds(3600);

		assertThat(this.mvc.get().uri("/orders?status=" + status + "&" + period)).bodyJson()
			.extractingPath("$.total")
			.isEqualTo(status.ordinal() + 1);
		assertThat(indicators(period)).bodyJson()
			.extractingPath("$.byStatus[" + status.ordinal() + "]")
			.asMap()
			.containsEntry("status", status.name())
			.containsEntry("orders", status.ordinal() + 1);
	}

	@ParameterizedTest
	@ValueSource(strings = { "customerId=1", "createdFrom=today", "createdBefore=2026-12-10" })
	void refusesAValueThatDoesNotConvert(String query) {
		assertThat(indicators(query)).hasStatus(HttpStatus.BAD_REQUEST);
	}

	@Test
	void countsTheOrdersOfEachCustomer() {
		order(ANA, 100, "PAID", NOON);
		order(ANA, 100, "CANCELLED", NOON);
		order(BRUNO, 100, "PENDING", NOON);
		UUID none = UUID.randomUUID();

		assertThat(
				this.mvc.get().uri("/orders/customers?customerId={a}&customerId={b}&customerId={c}", none, ANA, BRUNO))
			.hasStatusOk()
			.bodyJson()
			.isEqualTo("""
					[{ "customerId": "%s", "orders": 0 }, { "customerId": "%s", "orders": 2 },
					 { "customerId": "%s", "orders": 1 }]
					""".formatted(none, ANA, BRUNO), JsonCompareMode.STRICT);
	}

	@Test
	void countsForOnePageOfCustomersAtMost() {
		assertThat(this.mvc.get().uri("/orders/customers?" + customers(20))).hasStatusOk();
		assertThat(this.mvc.get().uri("/orders/customers?" + customers(21))).hasStatus(HttpStatus.BAD_REQUEST);
		assertThat(this.mvc.get().uri("/orders/customers")).hasStatus(HttpStatus.BAD_REQUEST);
	}

	private static String customers(int count) {
		return Stream.generate(() -> "customerId=" + UUID.randomUUID()).limit(count).collect(Collectors.joining("&"));
	}

	private long order(UUID customer, long cents, String status, Instant createdAt) {
		return this.orders.order(customer, "Ana Lima", 1, cents, status, createdAt);
	}

	private MvcTestResult indicators(String query) {
		return this.mvc.get().uri(URI.create("/orders/indicators?" + query)).exchange();
	}

}
