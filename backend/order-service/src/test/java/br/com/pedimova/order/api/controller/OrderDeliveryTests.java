package br.com.pedimova.order.api.controller;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import br.com.pedimova.order.Orders;
import br.com.pedimova.order.PostgresTestConfiguration;
import br.com.pedimova.order.SecurityTestConfiguration;
import br.com.pedimova.order.TestIdentityProvider;
import br.com.pedimova.order.core.security.AccessProfile;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.RepeatedTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import org.springframework.transaction.support.TransactionTemplate;

import static org.assertj.core.api.Assertions.assertThat;

/*
 * A paid order on its way to the customer: picked, shipped and delivered (RF15, RN16,
 * RN23).
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({ PostgresTestConfiguration.class, SecurityTestConfiguration.class })
class OrderDeliveryTests {

	@Autowired
	private MockMvcTester mvc;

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
	void takesAPaidOrderToTheCustomer() {
		long number = order("PAID");

		assertThat(step("picking", number, etagOf(number))).hasStatusOk()
			.bodyJson()
			.isLenientlyEqualTo("{ \"status\": \"PICKING\", \"trackingCode\": null }");
		assertThat(ship(number, etagOf(number), "  AA123456789BR ")).hasStatusOk()
			.bodyJson()
			.isLenientlyEqualTo("{ \"status\": \"SHIPPED\", \"trackingCode\": \"AA123456789BR\" }");
		MvcTestResult delivered = step("delivery", number, etagOf(number));

		assertThat(delivered).hasStatusOk()
			.bodyJson()
			.isLenientlyEqualTo("{ \"status\": \"DELIVERED\", \"trackingCode\": \"AA123456789BR\" }");
		// The answer is what a read would bring, version included.
		assertThat(delivered.getResponse().getHeader(HttpHeaders.ETAG)).isEqualTo(etagOf(number));
		// RN16: when, by whom, and every step of the way.
		assertThat(delivered).bodyJson()
			.extractingPath("$.history[-3:].status")
			.asArray()
			.containsExactly("PICKING", "SHIPPED", "DELIVERED");
		assertThat(delivered).bodyJson()
			.extractingPath("$.history[-1]")
			.asMap()
			.containsEntry("accountProfile", "STOCK_CLERK")
			.containsEntry("area", null)
			.containsEntry("note", null)
			.hasEntrySatisfying("accountName", (name) -> assertThat(name).isNotNull());
	}

	// RN08 and RF24: the stock hears that the units left, once and only then, and the
	// customer hears of both moments.
	@Test
	void tellsTheOthersWhenTheOrderLeavesAndArrives() {
		long number = order("PAID");
		this.jdbc.sql("DELETE FROM outbox_event").update();

		step("picking", number, etagOf(number));
		assertThat(news()).isEmpty();
		ship(number, etagOf(number), null);
		step("delivery", number, etagOf(number));

		assertThat(news()).containsExactly("order.shipped " + number + " 2", "order.delivered " + number + " 2");
	}

	// RF24: what the e-mail of the customer says, as the order has it.
	@Test
	void tellsTheCustomerTheTrackingCode() {
		long number = order("PICKING");

		ship(number, etagOf(number), "AA123456789BR");

		assertThat(this.jdbc.sql("""
				SELECT concat_ws(' ', order_state ->> 'trackingCode', order_state ->> 'totalCents',
					order_state #>> '{customer,name}')
				FROM outbox_event WHERE type = 'order.shipped'
				""").query(String.class).single()).isEqualTo("AA123456789BR 200 Ana Lima");
	}

	@ParameterizedTest
	@ValueSource(strings = { "{}", "{ \"trackingCode\": null }", "{ \"trackingCode\": \"   \" }" })
	void shipsWithoutATrackingCode(String body) {
		long number = order("PICKING");

		assertThat(post("shipment", number, etagOf(number), body, AccessProfile.STOCK_CLERK)).hasStatusOk()
			.bodyJson()
			.isLenientlyEqualTo("{ \"status\": \"SHIPPED\", \"trackingCode\": null }");
	}

	@ParameterizedTest
	@CsvSource({ "AA 123, Pattern", "<b>AA</b>, Pattern", "código, Pattern",
			"AAAAAAAAAABBBBBBBBBBCCCCCCCCCCDDDDDDDDDDE, Size" })
	void refusesATrackingCodeOutOfTheRules(String code, String rule) {
		long number = order("PICKING");

		MvcTestResult answer = ship(number, etagOf(number), code);

		assertThat(answer).hasStatus(HttpStatus.BAD_REQUEST);
		assertThat(answer).bodyJson().extractingPath("$.errors[0].pointer").isEqualTo("#/trackingCode");
		assertThat(answer).bodyJson().extractingPath("$.errors[0].code").isEqualTo(rule);
		assertThat(statusOf(number)).isEqualTo("PICKING");
	}

	// RN16: each step only from the one before it.
	@ParameterizedTest
	@CsvSource({ "picking, PENDING", "picking, AWAITING_PAYMENT", "picking, PICKING", "picking, SHIPPED",
			"picking, DELIVERED", "picking, CANCELLED", "shipment, PENDING", "shipment, AWAITING_PAYMENT",
			"shipment, PAID", "shipment, SHIPPED", "shipment, DELIVERED", "shipment, CANCELLED", "delivery, PENDING",
			"delivery, AWAITING_PAYMENT", "delivery, PAID", "delivery, PICKING", "delivery, DELIVERED",
			"delivery, CANCELLED" })
	void refusesAStepOutOfItsPlace(String step, String status) {
		long number = order(status);

		assertThat(step(step, number, etagOf(number))).hasStatus(HttpStatus.CONFLICT)
			.bodyJson()
			.extractingPath("$.type")
			.isEqualTo("urn:pedimova:problem:transition-not-allowed");
		assertThat(statusOf(number)).isEqualTo(status);
	}

	// RF02: who takes care of the warehouse, and nobody who sells or charges.
	@ParameterizedTest
	@CsvSource({ "picking, PAID", "shipment, PICKING", "delivery, SHIPPED" })
	void leavesItToTheWarehouse(String step, String status) {
		long number = order(status);

		for (AccessProfile profile : List.of(AccessProfile.ATTENDANT, AccessProfile.FINANCE)) {
			assertThat(post(step, number, etagOf(number), "{}", profile)).hasStatus(HttpStatus.FORBIDDEN);
		}
		assertThat(statusOf(number)).isEqualTo(status);
		assertThat(post(step, number, etagOf(number), "{}", AccessProfile.ADMIN)).hasStatusOk();
	}

	@ParameterizedTest
	@CsvSource({ "picking, PAID", "shipment, PICKING", "delivery, SHIPPED" })
	void asksForTheVersion(String step, String status) {
		long number = order(status);

		assertThat(step(step, number, "*")).hasStatus(HttpStatus.PRECONDITION_REQUIRED);
		assertThat(step(step, number, "\"999\"")).hasStatus(HttpStatus.PRECONDITION_FAILED);
		assertThat(statusOf(number)).isEqualTo(status);
		assertThat(step(step, 999_999, "\"0\"")).hasStatus(HttpStatus.NOT_FOUND);
	}

	// RN15 and RN23: somebody ships and somebody cancels the same order at the same
	// moment. The first one counts, and the other is told that the order changed.
	@RepeatedTest(5)
	void letsOnlyOneOfTwoPeopleDecide() throws Exception {
		long number = order("PICKING");
		String read = etagOf(number);
		CountDownLatch together = new CountDownLatch(1);
		try (ExecutorService people = Executors.newVirtualThreadPerTaskExecutor()) {
			Future<Integer> shipping = people.submit(() -> {
				together.await();
				return ship(number, read, null).getResponse().getStatus();
			});
			Future<Integer> cancelling = people.submit(() -> {
				together.await();
				return post("cancellation", number, read, "{ \"reason\": \"Desistência\" }", AccessProfile.FINANCE)
					.getResponse()
					.getStatus();
			});
			together.countDown();

			assertThat(List.of(shipping.get(), cancelling.get())).containsExactlyInAnyOrder(200, 412);
			assertThat(statusOf(number)).isEqualTo((shipping.get() == 200) ? "SHIPPED" : "CANCELLED");
		}
	}

	private MvcTestResult step(String step, long number, String version) {
		return post(step, number, version, "{}", AccessProfile.STOCK_CLERK);
	}

	private MvcTestResult ship(long number, String version, String trackingCode) {
		String code = (trackingCode != null) ? "\"" + trackingCode + "\"" : "null";
		return post("shipment", number, version, "{ \"trackingCode\": " + code + " }", AccessProfile.STOCK_CLERK);
	}

	private MvcTestResult post(String step, long number, String version, String body, AccessProfile profile) {
		return this.mvc.post()
			.uri("/orders/{number}/" + step, number)
			.header(HttpHeaders.AUTHORIZATION, "Bearer " + TestIdentityProvider.tokenFor(profile))
			.header(HttpHeaders.IF_MATCH, version)
			.contentType(MediaType.APPLICATION_JSON)
			.content(body)
			.exchange();
	}

	private String etagOf(long number) {
		return this.mvc.get().uri("/orders/{number}", number).exchange().getResponse().getHeader(HttpHeaders.ETAG);
	}

	private long order(String status) {
		return this.orders.order(UUID.randomUUID(), "Ana Lima", 2, 100, status, Instant.now().minusSeconds(60));
	}

	private String statusOf(long number) {
		return this.jdbc.sql("SELECT status FROM customer_order WHERE number = ?")
			.param(number)
			.query(String.class)
			.single();
	}

	private List<String> news() {
		return this.jdbc.sql("""
				SELECT type || ' ' || (order_state ->> 'number') || ' ' || (order_state #>> '{items,0,quantity}')
				FROM outbox_event ORDER BY position
				""").query(String.class).list();
	}

}
