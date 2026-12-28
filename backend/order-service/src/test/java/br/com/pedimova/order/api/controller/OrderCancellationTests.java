package br.com.pedimova.order.api.controller;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import br.com.pedimova.order.Orders;
import br.com.pedimova.order.PostgresTestConfiguration;
import br.com.pedimova.order.SecurityTestConfiguration;
import br.com.pedimova.order.TestIdentityProvider;
import br.com.pedimova.order.core.security.AccessProfile;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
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
 * The cancellation of an order by a person (RF17, RN15, RN23).
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({ PostgresTestConfiguration.class, SecurityTestConfiguration.class })
class OrderCancellationTests {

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

	@ParameterizedTest
	@ValueSource(strings = { "PENDING", "AWAITING_PAYMENT", "PAID", "PICKING" })
	void cancelsAnOrderThatHasNotLeft(String status) {
		long number = order(status);

		MvcTestResult answer = cancel(number, etagOf(number), "  O cliente desistiu  ");

		assertThat(answer).hasStatusOk().bodyJson().isLenientlyEqualTo("""
				{ "number": %d, "status": "CANCELLED", "cancellationReason": "USER_REQUEST" }
				""".formatted(number));
		assertThat(answer).bodyJson()
			.extractingPath("$.history[-1]")
			.asMap()
			.containsEntry("status", "CANCELLED")
			.containsEntry("note", "O cliente desistiu")
			.containsEntry("area", null)
			.containsKey("at")
			.hasEntrySatisfying("accountName", (name) -> assertThat(name).isNotNull())
			.hasEntrySatisfying("accountProfile", (profile) -> assertThat(profile).isNotNull());
		// The answer is what a read would bring, version included.
		assertThat(answer.getResponse().getHeader(HttpHeaders.ETAG)).isEqualTo(etagOf(number));
	}

	// RN23: it went on since the person read it, and nothing changes.
	@Test
	void changesNothingOverAnOldVersion() {
		long number = order("PENDING");
		String read = etagOf(number);
		this.transaction.executeWithoutResult((status) -> {
			this.jdbc
				.sql("UPDATE customer_order SET status = 'AWAITING_PAYMENT', version = version + 1 WHERE number = ?")
				.param(number)
				.update();
			this.jdbc.sql("""
					INSERT INTO order_history (order_id, status, area)
					SELECT id, 'AWAITING_PAYMENT', 'INVENTORY' FROM customer_order WHERE number = ?
					""").param(number).update();
		});

		assertThat(cancel(number, read, "Desistência")).hasStatus(HttpStatus.PRECONDITION_FAILED);
		assertThat(statusOf(number)).isEqualTo("AWAITING_PAYMENT");
	}

	// RF22: the payments hear that there is money to give back.
	@ParameterizedTest
	@CsvSource({ "PENDING,false", "AWAITING_PAYMENT,false", "PAID,true", "PICKING,true" })
	void saysWhetherThereIsMoneyToGiveBack(String status, String paid) {
		long number = order(status);

		assertThat(cancel(number, etagOf(number), "Desistência")).hasStatusOk();

		assertThat(this.jdbc.sql("SELECT order_state ->> 'paid' FROM outbox_event WHERE type = 'order.cancelled'")
			.query(String.class)
			.single()).isEqualTo(paid);
	}

	// The words of whoever cancelled it are for the company, and go nowhere.
	@Test
	void neverSendsTheWordsOfWhoeverCancelled() {
		long number = order("PAID");

		assertThat(cancel(number, etagOf(number), "Cliente difícil")).hasStatusOk();

		assertThat(this.jdbc.sql("SELECT order_state::text FROM outbox_event WHERE type = 'order.cancelled'")
			.query(String.class)
			.single()).contains("USER_REQUEST").doesNotContain("Cliente difícil");
	}

	// RF02: who sells cancels before the payment, and who takes care of the money,
	// after it.
	@ParameterizedTest
	@CsvSource({ "PENDING,ATTENDANT,FINANCE", "AWAITING_PAYMENT,ATTENDANT,FINANCE", "PAID,FINANCE,ATTENDANT",
			"PICKING,FINANCE,ATTENDANT" })
	void leavesItToTheProfileOfTheMoment(String status, String allowed, String refused) {
		long number = order(status);

		assertThat(cancel(number, etagOf(number), "Desistência", refused)).hasStatus(HttpStatus.FORBIDDEN)
			.bodyJson()
			.extractingPath("$.type")
			.isEqualTo("urn:pedimova:problem:cancellation-not-allowed");
		assertThat(statusOf(number)).isEqualTo(status);

		assertThat(cancel(number, etagOf(number), "Desistência", allowed)).hasStatusOk();
	}

	// RN15: one that left the warehouse is never cancelled, whoever asks.
	@ParameterizedTest
	@ValueSource(strings = { "SHIPPED", "DELIVERED", "CANCELLED" })
	void refusesAnOrderThatWentFurther(String status) {
		long number = order(status);

		for (String profile : List.of("ADMIN", "ATTENDANT", "FINANCE")) {
			assertThat(cancel(number, etagOf(number), "Desistência", profile)).hasStatus(HttpStatus.CONFLICT)
				.bodyJson()
				.extractingPath("$.type")
				.isEqualTo("urn:pedimova:problem:transition-not-allowed");
		}
		assertThat(statusOf(number)).isEqualTo(status);
	}

	@Test
	void asksForTheVersion() {
		long number = order("PENDING");

		assertThat(cancel(number, null, "Desistência")).hasStatus(HttpStatus.PRECONDITION_REQUIRED);
		assertThat(cancel(number, "*", "Desistência")).hasStatus(HttpStatus.PRECONDITION_REQUIRED);
		assertThat(statusOf(number)).isEqualTo("PENDING");
	}

	@Test
	void asksForAReasonOfUpTo200Characters() {
		long number = order("PENDING");

		assertThat(cancel(number, etagOf(number), "   ")).hasStatus(HttpStatus.BAD_REQUEST)
			.bodyJson()
			.extractingPath("$.errors[*].pointer")
			.asArray()
			.contains("#/reason");
		assertThat(cancel(number, etagOf(number), "a".repeat(201))).hasStatus(HttpStatus.BAD_REQUEST);
		assertThat(cancel(number, etagOf(number), "a".repeat(200))).hasStatusOk();
	}

	@Test
	void knowsAnOrderThatDoesNotExist() {
		assertThat(cancel(999_999, "\"0\"", "Desistência")).hasStatus(HttpStatus.NOT_FOUND);
	}

	private MvcTestResult cancel(long number, String version, String reason) {
		MockMvcTester.MockMvcRequestBuilder request = this.mvc.post()
			.uri("/orders/{number}/cancellation", number)
			.contentType(MediaType.APPLICATION_JSON)
			.content("{ \"reason\": \"" + reason + "\" }");
		return ((version != null) ? request.header(HttpHeaders.IF_MATCH, version) : request).exchange();
	}

	private MvcTestResult cancel(long number, String version, String reason, String profile) {
		return this.mvc.post()
			.uri("/orders/{number}/cancellation", number)
			.header(HttpHeaders.AUTHORIZATION,
					"Bearer " + TestIdentityProvider.tokenFor(AccessProfile.valueOf(profile)))
			.header(HttpHeaders.IF_MATCH, version)
			.contentType(MediaType.APPLICATION_JSON)
			.content("{ \"reason\": \"" + reason + "\" }")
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

}
