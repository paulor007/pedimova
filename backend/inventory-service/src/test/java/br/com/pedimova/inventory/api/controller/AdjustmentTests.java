package br.com.pedimova.inventory.api.controller;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import br.com.pedimova.inventory.PostgresTestConfiguration;
import br.com.pedimova.inventory.SecurityTestConfiguration;
import br.com.pedimova.inventory.Stock;
import br.com.pedimova.inventory.TestIdentityProvider;
import br.com.pedimova.inventory.domain.exception.StockItemNotFoundException;
import br.com.pedimova.inventory.domain.exception.UseNotRegisteredException;
import br.com.pedimova.inventory.domain.service.ProductUse;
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
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import org.springframework.transaction.annotation.Transactional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.BDDMockito.then;
import static org.mockito.BDDMockito.willAnswer;
import static org.mockito.BDDMockito.willThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;

/*
 * The adjustments of the stock and their history over HTTP (RF09, RF10). The masterdata
 * service is not here: what it answers to the registration of a use is chosen by each
 * test, and the call itself is in MasterdataProductUseTests.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Transactional
@Import({ PostgresTestConfiguration.class, SecurityTestConfiguration.class })
class AdjustmentTests {

	@Autowired
	private MockMvcTester mvc;

	@Autowired
	private JdbcClient jdbc;

	@MockitoBean
	private ProductUse productUse;

	private UUID thermos;

	private UUID blender;

	@BeforeEach
	void aProductInUseAndANewOne() {
		Stock stock = new Stock(this.jdbc);
		this.thermos = stock.product("COZ-001", "Garrafa térmica 1 L", 10, 42, 2);
		this.blender = stock.product("ELE-002", "Liquidificador 900 W", 4);
	}

	@ParameterizedTest
	@CsvSource({ "ENTRY,IN,5,47,45", "LOSS,OUT,5,37,35", "COUNT_CORRECTION,IN,1,43,41", "COUNT_CORRECTION,OUT,40,2,0" })
	void changesTheUnitsOfTheWarehouse(String type, String direction, int quantity, int physical, int available) {
		MvcTestResult answer = adjust(UUID.randomUUID(), this.thermos, type, direction, quantity, "Contagem de maio");

		assertThat(answer).hasStatus(HttpStatus.CREATED).bodyJson().isLenientlyEqualTo("""
				{
				  "product": { "id": "%s", "sku": "COZ-001", "name": "Garrafa térmica 1 L" },
				  "kind": "ADJUSTMENT",
				  "type": "%s",
				  "direction": "%s",
				  "quantity": %d,
				  "availableAfter": %d,
				  "reason": "Contagem de maio"
				}
				""".formatted(this.thermos, type, direction, quantity, available));
		assertThat(this.mvc.get().uri("/stock/balances/{id}", this.thermos)).bodyJson().isLenientlyEqualTo("""
				{ "physical": %d, "reserved": 2, "available": %d }
				""".formatted(physical, available));
	}

	// RN06 and RN09: the 2 units promised to orders do not leave.
	@Test
	void refusesToTakeOutMoreThanWhatIsAvailable() {
		MvcTestResult answer = adjust(UUID.randomUUID(), this.thermos, "LOSS", "OUT", 41, "Quebra");

		assertThat(answer).hasStatus(HttpStatus.CONFLICT)
			.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
			.bodyJson()
			.extractingPath("$.type")
			.isEqualTo("urn:pedimova:problem:insufficient-stock");
		assertThat(physical(this.thermos)).isEqualTo(42);
		assertThat(movements()).isZero();
	}

	@Test
	void refusesMoreUnitsThanAStockHolds() {
		UUID full = new Stock(this.jdbc).product("LIM-001", "Detergente", 0, 1_000_000_000, 0);

		assertThat(adjust(UUID.randomUUID(), full, "ENTRY", "IN", 1, "Compra"))
			.hasStatus(HttpStatus.UNPROCESSABLE_CONTENT);
		assertThat(physical(full)).isEqualTo(1_000_000_000);
	}

	// RN17: the use goes to the masterdata service before the first movement, and
	// only before the first.
	@Test
	void registersTheUseBeforeTheFirstMovement() {
		willAnswer((call) -> {
			assertThat(movements()).isZero();
			return null;
		}).given(this.productUse).register(this.blender);

		assertThat(adjust(UUID.randomUUID(), this.blender, "ENTRY", "IN", 3, "Compra")).hasStatus(HttpStatus.CREATED);
		assertThat(adjust(UUID.randomUUID(), this.blender, "ENTRY", "IN", 3, "Compra")).hasStatus(HttpStatus.CREATED);

		then(this.productUse).should(times(1)).register(this.blender);
		assertThat(physical(this.blender)).isEqualTo(6);
	}

	@Test
	void writesNothingWithoutTheRegistrationOfTheUse() {
		willThrow(new UseNotRegisteredException(null)).given(this.productUse).register(this.blender);

		assertThat(adjust(UUID.randomUUID(), this.blender, "ENTRY", "IN", 3, "Compra"))
			.hasStatus(HttpStatus.SERVICE_UNAVAILABLE)
			.bodyJson()
			.extractingPath("$.type")
			.isEqualTo("urn:pedimova:problem:use-not-registered");

		assertThat(physical(this.blender)).isZero();
		assertThat(movements()).isZero();
	}

	@Test
	void writesNothingAboutAProductThatNoLongerExists() {
		willThrow(new StockItemNotFoundException(this.blender)).given(this.productUse).register(this.blender);

		assertThat(adjust(UUID.randomUUID(), this.blender, "ENTRY", "IN", 3, "Compra")).hasStatus(HttpStatus.NOT_FOUND);

		assertThat(movements()).isZero();
	}

	// A refusal already certain does not leave the product marked as used.
	@Test
	void doesNotRegisterTheUseForAnAdjustmentItRefuses() {
		assertThat(adjust(UUID.randomUUID(), this.blender, "LOSS", "OUT", 1, "Quebra")).hasStatus(HttpStatus.CONFLICT);
		assertThat(adjust(UUID.randomUUID(), UUID.randomUUID(), "ENTRY", "IN", 1, "Compra"))
			.hasStatus(HttpStatus.NOT_FOUND);

		then(this.productUse).should(never()).register(any());
	}

	// The products already deactivated still have units to count and to lose.
	@Test
	void adjustsAProductThatIsNotActive() {
		this.jdbc.sql("UPDATE stock_item SET active = false WHERE product_id = ?").param(this.thermos).update();

		assertThat(adjust(UUID.randomUUID(), this.thermos, "LOSS", "OUT", 1, "Quebra")).hasStatus(HttpStatus.CREATED);
	}

	@Test
	void answersTheSameMovementToTheSameKey() {
		UUID key = UUID.randomUUID();
		String first = body(adjust(key, this.thermos, "ENTRY", "IN", 5, "Compra"));

		assertThat(body(adjust(key, this.thermos, "ENTRY", "IN", 5, "  Compra  "))).isEqualTo(first);

		assertThat(physical(this.thermos)).isEqualTo(47);
		assertThat(movements()).isEqualTo(1);
	}

	@ParameterizedTest
	@CsvSource({ "ENTRY,IN,6,Compra", "COUNT_CORRECTION,IN,5,Compra", "ENTRY,IN,5,Outro motivo" })
	void refusesAKeyThatBelongsToAnotherAdjustment(String type, String direction, int quantity, String reason) {
		UUID key = UUID.randomUUID();
		adjust(key, this.thermos, "ENTRY", "IN", 5, "Compra");

		assertThat(adjust(key, this.thermos, type, direction, quantity, reason))
			.hasStatus(HttpStatus.UNPROCESSABLE_CONTENT)
			.bodyJson()
			.extractingPath("$.type")
			.isEqualTo("urn:pedimova:problem:idempotency-key-reused");
		assertThat(adjust(key, this.blender, "ENTRY", "IN", 5, "Compra")).hasStatus(HttpStatus.UNPROCESSABLE_CONTENT);
		assertThat(physical(this.thermos)).isEqualTo(47);
	}

	@ParameterizedTest
	@CsvSource(delimiter = '|', textBlock = """
			"type":"ENTRY","direction":"IN","quantity":0,"reason":"Compra"          | #/quantity  | Min
			"type":"ENTRY","direction":"IN","quantity":-1,"reason":"Compra"         | #/quantity  | Min
			"type":"ENTRY","direction":"IN","quantity":1000001,"reason":"Compra"    | #/quantity  | Max
			"type":"ENTRY","direction":"IN","quantity":2.5,"reason":"Compra"        | #/quantity  | Type
			"type":"ENTRY","direction":"IN","reason":"Compra"                       | #/quantity  | NotNull
			"type":"ENTRY","direction":"IN","quantity":1                            | #/reason    | NotBlank
			"type":"ENTRY","direction":"IN","quantity":1,"reason":"   "             | #/reason    | NotBlank
			"type":"ENTRY","direction":"IN","quantity":1,"reason":"\\u2003"         | #/reason    | NotBlank
			"type":"ENTRY","direction":"OUT","quantity":1,"reason":"Compra"         | #/direction | ValidDirection
			"type":"LOSS","direction":"IN","quantity":1,"reason":"Quebra"           | #/direction | ValidDirection
			"type":"GIFT","direction":"IN","quantity":1,"reason":"Brinde"           | #/type      | Enum
			"direction":"IN","quantity":1,"reason":"Brinde"                         | #/type      | NotNull
			""")
	void saysWhichFieldIsOutOfItsRules(String fields, String pointer, String code) {
		MvcTestResult answer = post(UUID.randomUUID().toString(),
				"{\"productId\":\"" + this.thermos + "\"," + fields.strip() + "}");

		assertThat(answer).hasStatus(HttpStatus.BAD_REQUEST);
		assertThat(answer).bodyJson().extractingPath("$.errors[0].pointer").isEqualTo(pointer);
		assertThat(answer).bodyJson().extractingPath("$.errors[0].code").isEqualTo(code);
		assertThat(movements()).isZero();
	}

	@Test
	void takesAReasonOf200CharactersAndNoMore() {
		assertThat(adjust(UUID.randomUUID(), this.thermos, "ENTRY", "IN", 1, "ã".repeat(201)))
			.hasStatus(HttpStatus.BAD_REQUEST);
		assertThat(adjust(UUID.randomUUID(), this.thermos, "ENTRY", "IN", 1, " " + "ã".repeat(200) + " "))
			.hasStatus(HttpStatus.CREATED);
	}

	@ParameterizedTest
	@ValueSource(strings = { "", "1", "not-a-key" })
	void needsAKey(String key) {
		assertThat(post(key, json(this.thermos, "ENTRY", "IN", 1, "Compra"))).hasStatus(HttpStatus.BAD_REQUEST);
		assertThat(this.mvc.post()
			.uri("/stock/adjustments")
			.contentType(MediaType.APPLICATION_JSON)
			.content(json(this.thermos, "ENTRY", "IN", 1, "Compra"))).hasStatus(HttpStatus.BAD_REQUEST);
		assertThat(movements()).isZero();
	}

	// RF10: who made it, with the name the screens show.
	@Test
	void recordsWhoMadeTheAdjustment() {
		String token = TestIdentityProvider.sign(TestIdentityProvider.claimsFor("STOCK_CLERK")
			.subject("8f7d2a34-0000-4000-8000-000000000003")
			.claim("name", "Joana Ribeiro")
			.build());

		assertThat(this.mvc.post()
			.uri("/stock/adjustments")
			.header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
			.header("Idempotency-Key", UUID.randomUUID())
			.contentType(MediaType.APPLICATION_JSON)
			.content(json(this.thermos, "ENTRY", "IN", 1, "Compra"))).hasStatus(HttpStatus.CREATED)
			.bodyJson()
			.extractingPath("$.accountName")
			.isEqualTo("Joana Ribeiro");
		assertThat(this.jdbc.sql("SELECT account_id FROM stock_movement").query(String.class).single())
			.isEqualTo("8f7d2a34-0000-4000-8000-000000000003");
	}

	@Test
	void listsTheHistoryNewestFirst() {
		adjust(UUID.randomUUID(), this.thermos, "ENTRY", "IN", 5, "Compra");
		adjust(UUID.randomUUID(), this.blender, "ENTRY", "IN", 3, "Compra");
		adjust(UUID.randomUUID(), this.thermos, "LOSS", "OUT", 1, "Quebra");

		assertThat(history("")).extracting("quantity").containsExactly(1, 3, 5);
		assertThat(history("?direction=ASC")).extracting("quantity").containsExactly(5, 3, 1);
		assertThat(history("?productId=" + this.thermos)).extracting("availableAfter").containsExactly(44, 45);
		assertThat(history("?productId=" + UUID.randomUUID())).isEmpty();
	}

	@Test
	void bringsTheHistoryInPagesOfTwenty() {
		for (int number = 1; number <= 23; number++) {
			adjust(UUID.randomUUID(), this.thermos, "ENTRY", "IN", number, "Compra");
		}

		assertThat(history("?page=2")).extracting("quantity").containsExactly(3, 2, 1);
		assertThat(this.mvc.get().uri("/stock/movements?productId={id}&page=99", this.thermos)).bodyJson()
			.extractingPath("$.page")
			.isEqualTo(2);
	}

	private MvcTestResult adjust(UUID key, UUID product, String type, String direction, int quantity, String reason) {
		return post(key.toString(), json(product, type, direction, quantity, reason));
	}

	private MvcTestResult post(String key, String body) {
		return this.mvc.post()
			.uri("/stock/adjustments")
			.header("Idempotency-Key", key)
			.contentType(MediaType.APPLICATION_JSON)
			.content(body)
			.exchange();
	}

	private static String json(UUID product, String type, String direction, int quantity, String reason) {
		return """
				{"productId":"%s","type":"%s","direction":"%s","quantity":%d,"reason":"%s"}
				""".formatted(product, type, direction, quantity, reason);
	}

	private static String body(MvcTestResult result) {
		assertThat(result).hasStatus(HttpStatus.CREATED);
		return new String(result.getResponse().getContentAsByteArray(), java.nio.charset.StandardCharsets.UTF_8);
	}

	private List<Map<String, Object>> history(String query) {
		return com.jayway.jsonpath.JsonPath.read(new String(
				this.mvc.get().uri("/stock/movements" + query).exchange().getResponse().getContentAsByteArray(),
				java.nio.charset.StandardCharsets.UTF_8), "$.items");
	}

	private int physical(UUID product) {
		return this.jdbc.sql("SELECT physical FROM stock_item WHERE product_id = ?")
			.param(product)
			.query(Integer.class)
			.single();
	}

	private int movements() {
		return this.jdbc.sql("SELECT count(*) FROM stock_movement").query(Integer.class).single();
	}

}
