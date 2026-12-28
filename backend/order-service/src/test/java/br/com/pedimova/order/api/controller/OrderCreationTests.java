package br.com.pedimova.order.api.controller;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import br.com.pedimova.order.Orders;
import br.com.pedimova.order.PostgresTestConfiguration;
import br.com.pedimova.order.SecurityTestConfiguration;
import br.com.pedimova.order.TestIdentityProvider;
import br.com.pedimova.order.domain.exception.CustomerUnavailableException;
import br.com.pedimova.order.domain.exception.ProductsUnavailableException;
import br.com.pedimova.order.domain.exception.RecordsNotTakenException;
import br.com.pedimova.order.domain.model.OrderRecords;
import br.com.pedimova.order.domain.model.OrderRecords.CustomerCopy;
import br.com.pedimova.order.domain.model.OrderRecords.ProductCopy;
import br.com.pedimova.order.domain.service.Masterdata;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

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
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionTemplate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.BDDMockito.given;
import static org.mockito.BDDMockito.willReturn;
import static org.mockito.BDDMockito.willThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;

/*
 * The creation of an order (RF12): what it copies, what it refuses, and that asking twice
 * is the same as once (RN12). The masterdata service is a stand-in here; the calls to it
 * have tests of their own.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({ PostgresTestConfiguration.class, SecurityTestConfiguration.class })
class OrderCreationTests {

	private static final UUID CUSTOMER = UUID.randomUUID();

	private static final UUID BOTTLE = UUID.randomUUID();

	private static final UUID NOTEBOOK = UUID.randomUUID();

	@Autowired
	private MockMvcTester mvc;

	@Autowired
	private JdbcClient jdbc;

	@Autowired
	private TransactionTemplate transaction;

	@MockitoBean
	private Masterdata masterdata;

	// One person for all the requests of a test: each token has a subject of its own.
	private final String token = TestIdentityProvider
		.sign(TestIdentityProvider.claimsFor("ATTENDANT").claim("name", "Bruno Rocha").build());

	@BeforeEach
	void setUp() {
		given(this.masterdata.take(any(), any())).willAnswer((call) -> {
			assertThat(TransactionSynchronizationManager.isActualTransactionActive())
				.as("a transaction open during the call holds a connection for as long as it takes")
				.isFalse();
			assertThat(call.<UUID>getArgument(0)).isEqualTo(CUSTOMER);
			return records(8990);
		});
	}

	@AfterEach
	void removeTheOrders() {
		new Orders(this.jdbc, this.transaction).removeAll();
	}

	@Test
	void createsAPendingOrderWithWhatTheProductsAreToday() {
		MvcTestResult created = create(UUID.randomUUID(), order("PIX", item(NOTEBOOK, 3), item(BOTTLE, 2)));

		long number = number(created);
		assertThat(created).hasStatus(HttpStatus.CREATED)
			.hasHeader(HttpHeaders.LOCATION, "http://localhost/orders/" + number)
			.hasHeader(HttpHeaders.ETAG, "\"0\"")
			.bodyJson()
			.isLenientlyEqualTo("""
					{
					  "number": %d,
					  "customer": { "id": "%s", "name": "Maria da Silva" },
					  "items": [
					    { "productId": "%s", "sku": "ESC-010", "productName": "Caderno", "quantity": 3,
					      "unitPriceCents": 2590 },
					    { "productId": "%s", "sku": "COZ-001", "productName": "Garrafa térmica 1 L", "quantity": 2,
					      "unitPriceCents": 8990 }
					  ],
					  "itemCount": 5,
					  "totalCents": 25750,
					  "paymentMethod": "PIX",
					  "status": "PENDING",
					  "cancellationReason": null,
					  "refund": null,
					  "history": [
					    { "status": "PENDING", "accountName": "Bruno Rocha", "accountProfile": "ATTENDANT",
					      "area": null, "note": null }
					  ]
					}
					""".formatted(number, CUSTOMER, NOTEBOOK, BOTTLE));
		// What was answered is what was written, and the e-mail stays inside.
		assertThat(read(number)).bodyText().isEqualTo(textOf(created)).doesNotContain("example.com");
		assertThat(this.jdbc.sql("SELECT customer_email FROM customer_order").query(String.class).single())
			.isEqualTo("maria@example.com");
	}

	// RN03: what changes in the products later does not change the order.
	@Test
	void keepsThePriceOfTheDay() {
		long first = number(create(UUID.randomUUID(), order("CARD", item(BOTTLE, 1))));
		willReturn(records(9990)).given(this.masterdata).take(any(), any());

		long second = number(create(UUID.randomUUID(), order("CARD", item(BOTTLE, 1))));

		assertThat(read(first)).bodyJson().extractingPath("$.totalCents").isEqualTo(8990);
		assertThat(read(second)).bodyJson().extractingPath("$.totalCents").isEqualTo(9990);
		assertThat(second).isGreaterThan(first);
	}

	// The token only goes to the payments: whoever reads the order does not see it.
	@Test
	void keepsTheTokenOfACardToItself() {
		UUID key = UUID.randomUUID();
		String order = order("CARD", item(BOTTLE, 1));

		MvcTestResult created = create(key, order);

		assertThat(created).bodyText().doesNotContain("card_1");
		assertThat(this.jdbc.sql("SELECT card_token FROM customer_order").query(String.class).single())
			.isEqualTo("card_1");
		// The same order, asked for again with the card typed again.
		assertThat(create(key, order.replace("card_1", "card_2"))).hasStatus(HttpStatus.CREATED)
			.bodyText()
			.isEqualTo(textOf(created));
		assertThat(count()).isEqualTo(1);
	}

	// RN12: the answer was lost on the way, and the screen asks again.
	@Test
	void createsOneOrderForEachKey() {
		UUID key = UUID.randomUUID();
		String order = order("PIX", item(NOTEBOOK, 3), item(BOTTLE, 2));

		MvcTestResult first = create(key, order);
		MvcTestResult again = create(key, order);

		assertThat(again).hasStatus(HttpStatus.CREATED).bodyText().isEqualTo(textOf(first));
		assertThat(count()).isEqualTo(1);
		verify(this.masterdata, times(1)).take(any(), any());
		assertThat(create(UUID.randomUUID(), order)).hasStatus(HttpStatus.CREATED);
		assertThat(count()).isEqualTo(2);
	}

	// The same key with anything different is not the same request: whoever asked has
	// to know that the first order is there.
	@Test
	void refusesTheKeyOfAnotherOrder() {
		UUID key = UUID.randomUUID();
		create(key, order("PIX", item(BOTTLE, 2)));

		for (String other : List.of(order("PIX", item(BOTTLE, 3)), order("CARD", item(BOTTLE, 2)),
				order("PIX", item(NOTEBOOK, 2)), order("PIX", item(BOTTLE, 2), item(NOTEBOOK, 1)),
				order("PIX", item(BOTTLE, 2)).replace(CUSTOMER.toString(), UUID.randomUUID().toString()))) {
			assertRefused(create(key, other), HttpStatus.UNPROCESSABLE_CONTENT, "idempotency-key-reused");
		}
		String someoneElse = TestIdentityProvider.sign(TestIdentityProvider.claimsFor("ADMIN").build());
		assertRefused(create(key, order("PIX", item(BOTTLE, 2)), someoneElse), HttpStatus.UNPROCESSABLE_CONTENT,
				"idempotency-key-reused");
		assertThat(count()).isEqualTo(1);
	}

	@Test
	void refusesACustomerOrAProductThatCannotBeUsed() {
		willThrow(new CustomerUnavailableException()).given(this.masterdata).take(any(), any());
		assertRefused(create(UUID.randomUUID(), order("PIX", item(BOTTLE, 1))), HttpStatus.UNPROCESSABLE_CONTENT,
				"customer-unavailable");

		willThrow(new ProductsUnavailableException(List.of(BOTTLE))).given(this.masterdata).take(any(), any());
		MvcTestResult refusal = create(UUID.randomUUID(), order("PIX", item(BOTTLE, 1), item(NOTEBOOK, 1)));
		assertRefused(refusal, HttpStatus.UNPROCESSABLE_CONTENT, "products-unavailable");
		assertThat(refusal).bodyJson().extractingPath("$.productIds").asArray().containsExactly(BOTTLE.toString());

		assertThat(count()).isZero();
	}

	// RN17: without the word of the masterdata service, nothing is written, and the
	// same key works later.
	@Test
	void writesNothingWithoutTheConfirmationOfTheRecords() {
		UUID key = UUID.randomUUID();
		willThrow(new RecordsNotTakenException(null)).given(this.masterdata).take(any(), any());

		assertRefused(create(key, order("PIX", item(BOTTLE, 1))), HttpStatus.SERVICE_UNAVAILABLE,
				"masterdata-unavailable");
		assertThat(count()).isZero();

		willReturn(records(8990)).given(this.masterdata).take(any(), any());
		assertThat(create(key, order("PIX", item(BOTTLE, 1)))).hasStatus(HttpStatus.CREATED);
	}

	@ParameterizedTest
	@CsvSource(delimiter = '|',
			textBlock = """
					{"items":[{"productId":"%1$s","quantity":1}],"paymentMethod":"PIX"}                    | #/customerId         | NotNull
					{"customerId":"%1$s","items":[{"productId":"%1$s","quantity":1}]}                       | #/paymentMethod      | NotNull
					{"customerId":"%1$s","paymentMethod":"PIX"}                                              | #/items              | NotNull
					{"customerId":"%1$s","items":[],"paymentMethod":"PIX"}                                   | #/items              | Size
					{"customerId":"%1$s","items":[null],"paymentMethod":"PIX"}                               | #/items/0            | NotNull
					{"customerId":"%1$s","items":[{"quantity":1}],"paymentMethod":"PIX"}                    | #/items/0/productId  | NotNull
					{"customerId":"%1$s","items":[{"productId":"%1$s"}],"paymentMethod":"PIX"}              | #/items/0/quantity   | NotNull
					{"customerId":"%1$s","items":[{"productId":"%1$s","quantity":0}],"paymentMethod":"PIX"} | #/items/0/quantity   | Min
					{"customerId":"%1$s","items":[{"productId":"%1$s","quantity":-1}],"paymentMethod":"PIX"} | #/items/0/quantity  | Min
					{"customerId":"%1$s","items":[{"productId":"%1$s","quantity":1000001}],"paymentMethod":"PIX"} | #/items/0/quantity | Max
					{"customerId":"%1$s","items":[{"productId":"%1$s","quantity":1.5}],"paymentMethod":"PIX"} | #/items/0/quantity | Type
					{"customerId":"%1$s","items":[{"productId":"%1$s","quantity":1}],"paymentMethod":"CASH"} | #/paymentMethod     | Enum
					{"customerId":"%1$s","items":[{"productId":"%1$s","quantity":1},{"productId":"%1$s","quantity":2}],"paymentMethod":"PIX"} | #/items | EachProductOnce
					{"customerId":"%1$s","items":[{"productId":"%1$s","quantity":1}],"paymentMethod":"CARD"} | #/cardToken | CardTokenWithCard
					{"customerId":"%1$s","items":[{"productId":"%1$s","quantity":1}],"paymentMethod":"PIX","cardToken":"card_1"} | #/cardToken | CardTokenWithCard
					{"customerId":"%1$s","items":[{"productId":"%1$s","quantity":1}],"paymentMethod":"CARD","cardToken":"4111 1111 1111 1111"} | #/cardToken | Pattern
					""")
	void refusesAnOrderOutOfTheRules(String body, String pointer, String rule) {
		MvcTestResult refusal = create(UUID.randomUUID(), body.replace("%1$s", BOTTLE.toString()));

		assertThat(refusal).hasStatus(HttpStatus.BAD_REQUEST)
			.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON);
		assertThat(refusal).bodyJson().extractingPath("$.errors.length()").isEqualTo(1);
		assertThat(refusal).bodyJson().extractingPath("$.errors[0].pointer").isEqualTo(pointer);
		assertThat(refusal).bodyJson().extractingPath("$.errors[0].code").isEqualTo(rule);
		verify(this.masterdata, never()).take(any(), any());
	}

	@Test
	void asksForAKey() {
		assertThat(this.mvc.post()
			.uri("/orders")
			.header(HttpHeaders.AUTHORIZATION, "Bearer " + this.token)
			.contentType(MediaType.APPLICATION_JSON)
			.content(order("PIX", item(BOTTLE, 1)))).hasStatus(HttpStatus.BAD_REQUEST);
		assertThat(count()).isZero();
	}

	private static OrderRecords records(long priceOfTheBottle) {
		return new OrderRecords(new CustomerCopy(CUSTOMER, "Maria da Silva", "maria@example.com"),
				Map.of(BOTTLE, new ProductCopy(BOTTLE, "COZ-001", "Garrafa térmica 1 L", priceOfTheBottle), NOTEBOOK,
						new ProductCopy(NOTEBOOK, "ESC-010", "Caderno", 2590)));
	}

	private static String order(String paymentMethod, String... items) {
		String cardToken = "CARD".equals(paymentMethod) ? ", \"cardToken\": \"card_1\"" : "";
		return "{ \"customerId\": \"%s\", \"paymentMethod\": \"%s\", \"items\": [%s]%s }".formatted(CUSTOMER,
				paymentMethod, String.join(",", items), cardToken);
	}

	private static String item(UUID product, int quantity) {
		return "{ \"productId\": \"%s\", \"quantity\": %d }".formatted(product, quantity);
	}

	private MvcTestResult create(UUID key, String body) {
		return create(key, body, this.token);
	}

	private MvcTestResult create(UUID key, String body, String token) {
		return this.mvc.post()
			.uri("/orders")
			.header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
			.header("Idempotency-Key", key)
			.contentType(MediaType.APPLICATION_JSON)
			.content(body)
			.exchange();
	}

	private MvcTestResult read(long number) {
		return this.mvc.get().uri("/orders/{number}", number).exchange();
	}

	private long number(MvcTestResult created) {
		assertThat(created).hasStatus(HttpStatus.CREATED);
		return Long
			.parseLong(created.getResponse().getHeader(HttpHeaders.LOCATION).replace("http://localhost/orders/", ""));
	}

	private static String textOf(MvcTestResult result) {
		return new String(result.getResponse().getContentAsByteArray(), java.nio.charset.StandardCharsets.UTF_8);
	}

	private int count() {
		return this.jdbc.sql("SELECT count(*) FROM customer_order").query(Integer.class).single();
	}

	private static void assertRefused(MvcTestResult result, HttpStatus status, String type) {
		assertThat(result).hasStatus(status)
			.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
			.bodyJson()
			.extractingPath("$.type")
			.isEqualTo("urn:pedimova:problem:" + type);
	}

}
