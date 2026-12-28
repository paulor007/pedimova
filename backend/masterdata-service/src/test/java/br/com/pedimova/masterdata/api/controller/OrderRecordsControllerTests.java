package br.com.pedimova.masterdata.api.controller;

import java.util.Arrays;
import java.util.UUID;
import java.util.stream.Collectors;

import br.com.pedimova.masterdata.PostgresTestConfiguration;
import br.com.pedimova.masterdata.SecurityTestConfiguration;
import br.com.pedimova.masterdata.TestIdentityProvider;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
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
 * What the service of the orders asks before it writes an order (RN17). The marks are
 * committed, so nothing here runs in a transaction of the test.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({ PostgresTestConfiguration.class, SecurityTestConfiguration.class })
class OrderRecordsControllerTests {

	@Autowired
	private MockMvcTester mvc;

	@Autowired
	private JdbcClient jdbc;

	@Autowired
	private TransactionTemplate transaction;

	private UUID customer;

	private UUID bottle;

	private UUID notebook;

	@BeforeEach
	void insertTheRecords() {
		this.customer = this.jdbc.sql("""
				INSERT INTO customer (kind, name, document, email, phone, postal_code, street, number,
				                      district, city, state)
				VALUES ('PERSON', 'Maria da Silva', '52998224725', 'maria@example.com', '31998765432', '30130010',
				        'Avenida Afonso Pena', '1500', 'Centro', 'Belo Horizonte', 'MG')
				RETURNING id
				""").query(UUID.class).single();
		this.bottle = insertProduct("COZ-001", "Garrafa térmica 1 L", 8990);
		this.notebook = insertProduct("ESC-010", "Caderno", 2590);
	}

	@AfterEach
	void removeTheRecords() {
		this.transaction.executeWithoutResult((status) -> {
			this.jdbc.sql("SET LOCAL session_replication_role = replica").update();
			this.jdbc.sql("DELETE FROM product").update();
			this.jdbc.sql("DELETE FROM customer").update();
		});
	}

	@Test
	void answersWhatTheOrderCopiesAndKeepsTheRecordsForGood() {
		assertThat(take(this.customer, this.bottle, this.notebook)).hasStatusOk().bodyJson().isStrictlyEqualTo("""
				{
				  "customer": { "id": "%s", "name": "Maria da Silva", "email": "maria@example.com" },
				  "products": [
				    { "id": "%s", "sku": "COZ-001", "name": "Garrafa térmica 1 L", "priceCents": 8990 },
				    { "id": "%s", "sku": "ESC-010", "name": "Caderno", "priceCents": 2590 }
				  ]
				}
				""".formatted(this.customer, this.bottle, this.notebook));

		assertThat(used()).isEqualTo(3);
	}

	// An answer that never came is asked for again, and the marks are the first ones.
	@Test
	void changesNothingWhenItIsRepeated() {
		take(this.customer, this.bottle);
		take(this.customer, this.bottle);

		assertThat(this.jdbc.sql("SELECT version FROM customer").query(Long.class).single()).isEqualTo(1);
		assertThat(
				this.jdbc.sql("SELECT version FROM product WHERE id = ?").param(this.bottle).query(Long.class).single())
			.isEqualTo(1);
	}

	@Test
	void marksNothingWhenAProductCannotBeSold() {
		this.jdbc.sql("UPDATE product SET active = false WHERE id = ?").param(this.notebook).update();
		UUID unknown = UUID.randomUUID();

		MvcTestResult refusal = take(this.customer, this.bottle, this.notebook, unknown);

		assertThat(refusal).hasStatus(HttpStatus.UNPROCESSABLE_CONTENT)
			.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
			.bodyJson()
			.extractingPath("$.type")
			.isEqualTo("urn:pedimova:problem:records-unavailable");
		assertThat(refusal).bodyJson().extractingPath("$.customerAvailable").isEqualTo(true);
		assertThat(refusal).bodyJson()
			.extractingPath("$.unavailableProducts")
			.asArray()
			.containsExactlyInAnyOrder(this.notebook.toString(), unknown.toString());
		assertThat(used()).isZero();
	}

	@Test
	void marksNothingWhenTheCustomerIsInactiveOrDoesNotExist() {
		this.jdbc.sql("UPDATE customer SET active = false").update();

		for (UUID id : new UUID[] { this.customer, UUID.randomUUID() }) {
			MvcTestResult refusal = take(id, this.bottle);
			assertThat(refusal).hasStatus(HttpStatus.UNPROCESSABLE_CONTENT);
			assertThat(refusal).bodyJson().extractingPath("$.customerAvailable").isEqualTo(false);
			assertThat(refusal).bodyJson().extractingPath("$.unavailableProducts").asArray().isEmpty();
		}
		assertThat(used()).isZero();
	}

	@ParameterizedTest
	@ValueSource(strings = { "{}", "{ \"customerId\": null, \"productIds\": [] }",
			"{ \"customerId\": \"0190a1b2-0000-7000-8000-000000000001\", \"productIds\": [null] }" })
	void refusesAnIncompleteRequest(String body) {
		assertThat(post(body)).hasStatus(HttpStatus.BAD_REQUEST);
	}

	private MvcTestResult take(UUID customerId, UUID... productIds) {
		String products = Arrays.stream(productIds).map((id) -> "\"" + id + "\"").collect(Collectors.joining(","));
		return post("{ \"customerId\": \"%s\", \"productIds\": [%s] }".formatted(customerId, products));
	}

	private MvcTestResult post(String body) {
		String token = TestIdentityProvider.sign(TestIdentityProvider.claimsFor("ORDER_RECORDS").build());
		return this.mvc.post()
			.uri("/internal/order-records")
			.header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
			.contentType(MediaType.APPLICATION_JSON)
			.content(body)
			.exchange();
	}

	private int used() {
		return this.jdbc.sql("""
				SELECT (SELECT count(*) FROM product WHERE in_use_since IS NOT NULL)
				     + (SELECT count(*) FROM customer WHERE in_use_since IS NOT NULL)
				""").query(Integer.class).single();
	}

	private UUID insertProduct(String sku, String name, long priceCents) {
		return this.jdbc.sql("""
				INSERT INTO product (sku, name, description, category, price_cents, minimum_stock)
				VALUES (?, ?, '', 'OFFICE', ?, 0) RETURNING id
				""").params(sku, name, priceCents).query(UUID.class).single();
	}

}
