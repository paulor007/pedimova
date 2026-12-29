package br.com.pedimova.ops.api.controller;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import br.com.pedimova.ops.PostgresTestConfiguration;
import br.com.pedimova.ops.SecurityTestConfiguration;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.assertj.MockMvcTester;

import static org.assertj.core.api.Assertions.assertThat;

/*
 * The trail as the screen reads it.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({ PostgresTestConfiguration.class, SecurityTestConfiguration.class })
class EventControllerTests {

	private static final Instant NOON = Instant.parse("2026-12-29T12:00:00Z");

	@Autowired
	private MockMvcTester mvc;

	@Autowired
	private JdbcClient jdbc;

	@BeforeEach
	void startEmpty() {
		this.jdbc.sql("TRUNCATE event, delivery").update();
	}

	@Test
	void showsTheLastToHappenFirstWithHowEachServiceStands() {
		event("ORDER_CREATED", 1042, 0);
		UUID paid = event("ORDER_PAID", 1042, 5);
		UUID shipped = event("ORDER_SHIPPED", 1042, 9);
		delivery(paid, "notifications.orders", "PROCESSED");
		delivery(shipped, "notifications.orders", "RETRYING");
		delivery(shipped, "inventory.orders", "PROCESSED");

		assertThat(this.mvc.get().uri("/ops/events")).hasStatusOk().bodyJson().isLenientlyEqualTo("""
				{"page":1,"pageCount":1,"first":1,"last":3,"total":3,"items":[
				 {"id":"%s","type":"ORDER_SHIPPED","source":"ORDERS","orderNumber":1042,
				  "occurredAt":"2026-12-29T12:00:09Z","traceId":null,"deliveries":[
				   {"queue":"inventory.orders","service":"INVENTORY","status":"PROCESSED","attempts":null},
				   {"queue":"notifications.orders","service":"NOTIFICATIONS","status":"RETRYING"}]},
				 {"type":"ORDER_PAID"},{"type":"ORDER_CREATED","deliveries":[]}]}
				""".formatted(shipped));
	}

	@ParameterizedTest
	@CsvSource(delimiter = '|',
			value = { "?orderNumber=1042|ORDER_PAID,ORDER_CREATED", "?orderNumber=104|",
					"?type=ORDER_CREATED|ORDER_CREATED", "?status=DEAD|STOCK_RESERVED",
					"?status=PROCESSED|ORDER_PAID,STOCK_RESERVED", "?status=DEAD&orderNumber=1042|",
					"?type=ORDER_PAID&status=PROCESSED&orderNumber=1042|ORDER_PAID" })
	void filters(String query, String types) {
		event("ORDER_CREATED", 1042, 0);
		UUID reserved = event("STOCK_RESERVED", 1043, 1);
		UUID paid = event("ORDER_PAID", 1042, 2);
		delivery(paid, "notifications.orders", "PROCESSED");
		delivery(reserved, "orders.stock", "DEAD");
		delivery(reserved, "inventory.orders", "PROCESSED");

		assertThat(this.mvc.get().uri("/ops/events" + query)).hasStatusOk()
			.bodyJson()
			.extractingPath("$.items[*].type")
			.asArray()
			.containsExactlyElementsOf((types != null) ? List.of(types.split(",")) : List.of());
	}

	@Test
	void showsTwentyAtATime() {
		for (int second = 0; second < 45; second++) {
			event("ORDER_CREATED", 1000 + second, second);
		}

		assertThat(this.mvc.get().uri("/ops/events?page=2")).bodyJson()
			.isLenientlyEqualTo("{\"page\":2,\"pageCount\":3,\"first\":21,\"last\":40,\"total\":45}");
		assertThat(this.mvc.get().uri("/ops/events?page=2")).bodyJson()
			.extractingPath("$.items[0].orderNumber")
			.isEqualTo(1024);
		assertThat(this.mvc.get().uri("/ops/events?page=99")).bodyJson()
			.isLenientlyEqualTo("{\"page\":3,\"first\":41,\"last\":45}");
	}

	@Test
	void hasOnePageWithNothingInIt() {
		assertThat(this.mvc.get().uri("/ops/events")).bodyJson()
			.isStrictlyEqualTo("{\"items\":[],\"page\":1,\"pageCount\":1,\"first\":0,\"last\":0,\"total\":0}");
	}

	@Test
	void showsWhatAnEventSays() {
		UUID paid = event("ORDER_PAID", 1042, 0);

		assertThat(this.mvc.get().uri("/ops/events/{id}", paid)).hasStatusOk().bodyJson().isLenientlyEqualTo("""
				{"id":"%s","type":"ORDER_PAID","source":"ORDERS","deliveries":[],
				 "content":{"type":"x","order":{"number":1042}}}
				""".formatted(paid));
	}

	@Test
	void saysThatThereIsNoSuchEvent() {
		assertThat(this.mvc.get().uri("/ops/events/{id}", UUID.randomUUID())).hasStatus(HttpStatus.NOT_FOUND)
			.bodyJson()
			.extractingPath("$.detail")
			.asString()
			.startsWith("There is no event with id");
	}

	@ParameterizedTest
	@ValueSource(strings = { "?type=ORDER_PAINTED", "?status=LOST", "?orderNumber=abc", "?page=x", "/not-an-id" })
	void refusesWhatDoesNotConvert(String rest) {
		assertThat(this.mvc.get().uri("/ops/events" + rest)).hasStatus(HttpStatus.BAD_REQUEST);
	}

	private UUID event(String type, long orderNumber, int second) {
		return this.jdbc.sql("""
				INSERT INTO event (id, type, order_number, occurred_at, content)
				VALUES (uuidv7(), :type, :order, :at::timestamptz, json_build_object('type', 'x', 'order',
				    json_build_object('number', :order::bigint)))
				RETURNING id
				""")
			.param("type", type)
			.param("order", orderNumber)
			.param("at", NOON.plusSeconds(second).toString())
			.query(UUID.class)
			.single();
	}

	private void delivery(UUID event, String queue, String status) {
		this.jdbc.sql("INSERT INTO delivery (event_id, queue, status, updated_at) VALUES (?, ?, ?, now())")
			.params(event, queue, status)
			.update();
	}

}
