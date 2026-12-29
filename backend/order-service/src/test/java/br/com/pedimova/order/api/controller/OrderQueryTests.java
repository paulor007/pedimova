package br.com.pedimova.order.api.controller;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.util.stream.LongStream;

import br.com.pedimova.order.Orders;
import br.com.pedimova.order.PostgresTestConfiguration;
import br.com.pedimova.order.SecurityTestConfiguration;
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
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import org.springframework.transaction.support.TransactionTemplate;

import static org.assertj.core.api.Assertions.assertThat;

/*
 * The list of the orders (RF13) and one of them (RF14).
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({ PostgresTestConfiguration.class, SecurityTestConfiguration.class })
class OrderQueryTests {

	private static final UUID ANA = UUID.randomUUID();

	private static final UUID BRUNO = UUID.randomUUID();

	@Autowired
	private MockMvcTester mvc;

	@Autowired
	private JdbcClient jdbc;

	@Autowired
	private TransactionTemplate transaction;

	private Orders orders;

	private long pending;

	private long paid;

	private long cancelled;

	@BeforeEach
	void insertTheOrders() {
		this.orders = new Orders(this.jdbc, this.transaction);
		this.pending = this.orders.order(ANA, "Ana Lima", 2, 1000, "PENDING", Instant.parse("2026-12-03T12:00:00Z"));
		this.paid = this.orders.order(BRUNO, "Bruno Dias", 1, 9000, "PAID", Instant.parse("2026-12-01T03:00:00Z"));
		this.cancelled = this.orders.order(ANA, "Ana Lima", 5, 100, "CANCELLED", Instant.parse("2026-12-02T12:00:00Z"));
	}

	@AfterEach
	void removeTheOrders() {
		this.orders.removeAll();
	}

	@Test
	void listsTheNewestFirst() {
		assertThat(numbers("")).containsExactly(this.pending, this.cancelled, this.paid);
		assertThat(list("")).bodyJson()
			.extractingPath("$.items[0]")
			.asMap()
			.containsOnlyKeys("id", "number", "createdAt", "customer", "itemCount", "totalCents", "paymentMethod",
					"status", "labSession")
			.containsEntry("createdAt", "2026-12-03T12:00:00Z")
			.containsEntry("itemCount", 2)
			.containsEntry("totalCents", 2000)
			.containsEntry("status", "PENDING");
	}

	@Test
	void sortsByDateAndByTotal() {
		assertThat(numbers("direction=ASC")).containsExactly(this.paid, this.cancelled, this.pending);
		assertThat(numbers("sortColumn=TOTAL&direction=ASC")).containsExactly(this.cancelled, this.pending, this.paid);
		assertThat(numbers("sortColumn=TOTAL")).containsExactly(this.paid, this.pending, this.cancelled);
	}

	@Test
	void filtersBySituationCustomerAndPeriod() {
		assertThat(numbers("status=PAID")).containsExactly(this.paid);
		assertThat(numbers("status=PAID&status=PENDING")).containsExactly(this.pending, this.paid);
		assertThat(numbers("status=PAID,PENDING")).containsExactly(this.pending, this.paid);
		assertThat(numbers("customerId=" + ANA)).containsExactly(this.pending, this.cancelled);
		assertThat(numbers("customerId=" + ANA + "&status=PAID")).isEmpty();
		// The first moment counts, and the last does not: a day follows the other.
		assertThat(numbers("createdFrom=2026-12-02T12:00:00Z&createdBefore=2026-12-03T12:00:00Z"))
			.containsExactly(this.cancelled);
		// Midnight in Brazil, as the screens send it.
		assertThat(numbers("createdFrom=2026-12-01T00:00:00-03:00&createdBefore=2026-12-02T00:00:00-03:00"))
			.containsExactly(this.paid);
	}

	@Test
	void searchesByPartOfTheNumber() {
		String number = String.valueOf(this.paid);

		assertThat(numbers("search=" + number)).containsExactly(this.paid);
		assertThat(numbers("search=%23" + number)).containsExactly(this.paid);
		assertThat(numbers("search=%20" + number + "%20")).containsExactly(this.paid);
		assertThat(numbers("search=" + number.substring(0, number.length() - 1))).contains(this.paid);
		assertThat(numbers("search=%20")).hasSize(3);
	}

	// What is not part of a number finds nothing, and never everything.
	@ParameterizedTest
	@ValueSource(strings = { "Ana", "%25", "_", "1 0", "%23%23", "-1", "٣" })
	void findsNothingForWhatIsNotANumber(String search) {
		assertThat(numbers("search=" + search)).isEmpty();
	}

	@Test
	void bringsTwentyAPageAndTheNearestOne() {
		LongStream.range(0, 20)
			.forEach((day) -> this.orders.order(BRUNO, "Bruno Dias", 1, 100, "PENDING",
					Instant.parse("2026-11-01T12:00:00Z").plusSeconds(day)));

		assertThat(list("")).bodyJson().isLenientlyEqualTo("""
				{ "page": 1, "pageCount": 2, "first": 1, "last": 20, "total": 23 }
				""");
		assertThat(list("page=9")).bodyJson().isLenientlyEqualTo("""
				{ "page": 2, "pageCount": 2, "first": 21, "last": 23, "total": 23 }
				""");
		assertThat(list("status=SHIPPED")).bodyJson().isLenientlyEqualTo("""
				{ "items": [], "page": 1, "pageCount": 1, "first": 0, "last": 0, "total": 0 }
				""");
	}

	@ParameterizedTest
	@ValueSource(strings = { "status=LOST", "customerId=1", "createdFrom=yesterday", "sortColumn=CUSTOMER", "page=x" })
	void refusesAValueThatDoesNotConvert(String query) {
		assertThat(list(query)).hasStatus(HttpStatus.BAD_REQUEST);
	}

	@Test
	void showsAnOrderWithItsHistory() {
		MvcTestResult order = this.mvc.get().uri("/orders/{number}", this.cancelled).exchange();

		assertThat(order).hasStatusOk().bodyJson().isLenientlyEqualTo("""
				{
				  "number": %d,
				  "status": "CANCELLED",
				  "cancellationReason": "INSUFFICIENT_STOCK",
				  "items": [{ "sku": "COZ-001", "quantity": 5, "unitPriceCents": 100 }],
				  "history": [
				    { "status": "PENDING", "area": "ORDERS", "accountName": null, "accountProfile": null },
				    { "status": "CANCELLED", "area": "ORDERS" }
				  ]
				}
				""".formatted(this.cancelled));
	}

	// The screen that follows an order asks often, and receives little while nothing
	// changes.
	@Test
	void answersWithoutTheBodyWhileNothingChanges() {
		MvcTestResult first = this.mvc.get().uri("/orders/{number}", this.pending).exchange();

		assertThat(this.mvc.get()
			.uri("/orders/{number}", this.pending)
			.header(HttpHeaders.IF_NONE_MATCH, first.getResponse().getHeader(HttpHeaders.ETAG)))
			.hasStatus(HttpStatus.NOT_MODIFIED)
			.body()
			.isEmpty();
	}

	@ParameterizedTest
	@ValueSource(strings = { "999999", "0", "-5" })
	void knowsAnOrderThatDoesNotExist(String number) {
		assertThat(this.mvc.get().uri("/orders/" + number)).hasStatus(HttpStatus.NOT_FOUND);
	}

	@Test
	void refusesANumberThatIsNotOne() {
		assertThat(this.mvc.get().uri("/orders/abc")).hasStatus(HttpStatus.BAD_REQUEST);
	}

	private MvcTestResult list(String query) {
		return this.mvc.get().uri(java.net.URI.create("/orders?" + query.replace(" ", "%20"))).exchange();
	}

	private List<Long> numbers(String query) {
		MvcTestResult result = list(query);
		assertThat(result).hasStatusOk();
		try {
			List<Number> numbers = com.jayway.jsonpath.JsonPath.read(result.getResponse().getContentAsString(),
					"$.items[*].number");
			return numbers.stream().map(Number::longValue).toList();
		}
		catch (java.io.UnsupportedEncodingException ex) {
			throw new IllegalStateException(ex);
		}
	}

}
