package br.com.pedimova.order.infrastructure.messaging;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;

import br.com.pedimova.order.Orders;
import br.com.pedimova.order.PostgresTestConfiguration;
import br.com.pedimova.order.RabbitTestConfiguration;
import br.com.pedimova.order.TrailQueue;
import br.com.pedimova.order.domain.service.StockAnswerService;
import org.awaitility.Awaitility;
import org.awaitility.core.ThrowingRunnable;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.testcontainers.rabbitmq.RabbitMQContainer;

import org.springframework.amqp.core.Message;
import org.springframework.amqp.core.MessageBuilder;
import org.springframework.amqp.rabbit.connection.CachingConnectionFactory;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.transaction.CannotCreateTransactionException;
import org.springframework.transaction.support.TransactionTemplate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.BDDMockito.willAnswer;

/*
 * From an order in the database to RabbitMQ, and from the answer of the stock to the
 * order, with the queues and the accounts of the platform. The stock is played by the
 * test, with the account of its service.
 */
@SpringBootTest(properties = { "spring.rabbitmq.listener.simple.auto-startup=true",
		"spring.rabbitmq.listener.simple.retry.initial-interval=20ms",
		"spring.rabbitmq.listener.simple.retry.max-retries=2", "pedimova.outbox.scheduled=true",
		"pedimova.outbox.pause=50ms" })
@Import({ PostgresTestConfiguration.class, RabbitTestConfiguration.class })
@ExtendWith(OutputCaptureExtension.class)
class StockAnswerListenerTests {

	private static final String DEAD = "orders.stock.dlq";

	@Autowired
	private RabbitMQContainer rabbit;

	@Autowired
	private JdbcClient jdbc;

	@Autowired
	private TransactionTemplate transaction;

	@MockitoSpyBean
	private StockAnswerService stockAnswers;

	private CachingConnectionFactory connectionOfTheInventory;

	private RabbitTemplate inventory;

	private CachingConnectionFactory connectionOfAnOperator;

	private RabbitTemplate operator;

	private TrailQueue trail;

	private Orders orders;

	// No account of a service reads the dead letter queue: that takes a person.
	@BeforeEach
	void connect() throws Exception {
		this.rabbit.execInContainer("rabbitmqctl", "add_user", "operator", "operator");
		this.rabbit.execInContainer("rabbitmqctl", "set_permissions", "-p", "pedimova", "operator", "", "", ".*");
		this.connectionOfTheInventory = connection("inventory");
		this.inventory = new RabbitTemplate(this.connectionOfTheInventory);
		this.connectionOfAnOperator = connection("operator");
		this.operator = new RabbitTemplate(this.connectionOfAnOperator);
		this.trail = new TrailQueue(this.operator);
		this.orders = new Orders(this.jdbc, this.transaction);
	}

	@AfterEach
	void clean() {
		while (this.inventory.receive("inventory.orders", 200) != null) {
			continue;
		}
		this.connectionOfTheInventory.destroy();
		this.connectionOfAnOperator.destroy();
		this.orders.removeAll();
	}

	@Test
	void tellsTheStockOfAnOrderAndHearsTheAnswer() {
		UUID order = pending();

		assertThat(bodyOf(this.inventory.receive("inventory.orders", 10_000))).contains("\"order.created\"")
			.contains(order.toString());
		String answer = send("stock.reserved", event("stock.reserved", order));

		eventually(() -> assertThat(statusOf(order)).isEqualTo("AWAITING_PAYMENT"));
		eventually(() -> assertThat(this.trail.saidOf(answer)).containsExactly("orders.stock PROCESSED"));
	}

	@Test
	void endsTheOrderThatTheStockRejects() {
		UUID order = pending();

		send("stock.rejected", event("stock.rejected", order));

		eventually(() -> assertThat(statusOf(order)).isEqualTo("CANCELLED"));
	}

	// One order goes by the services in one trace: what the answer changes here is in
	// the trace the answer came with.
	@Test
	void goesOnInTheTraceOfTheAnswer() {
		UUID order = pending();
		String trace = "4bf92f3577b34da6a3ce929d0e0e4736";

		this.inventory.send("pedimova.events", "stock.rejected",
				MessageBuilder.withBody(event("stock.rejected", order).getBytes(StandardCharsets.UTF_8))
					.setContentType("application/json")
					.setHeader("traceparent", "00-" + trace + "-00f067aa0ba902b7-01")
					.build());

		eventually(
				() -> assertThat(this.jdbc.sql("SELECT trace_parent FROM outbox_event WHERE type = 'order.cancelled'")
					.query(String.class)
					.optional()).hasValueSatisfying((parent) -> assertThat(parent).startsWith("00-" + trace + "-")));
	}

	// One bad message does not stop the ones behind it, and is not lost. The last
	// one is about an order that does not exist.
	@ParameterizedTest
	@ValueSource(strings = { "Isto não é um JSON", "{\"id\":\"8f7d2a34-0000-4000-8000-000000000001\"}",
			"{\"id\":\"8f7d2a34-0000-4000-8000-000000000001\",\"type\":\"stock.reserved\",\"reservation\":{}}",
			"{\"id\":\"8f7d2a34-0000-4000-8000-000000000001\",\"type\":\"stock.painted\",\"reservation\":{\"orderId\":\"8f7d2a34-0000-4000-8000-000000000002\"}}",
			"{\"id\":\"8f7d2a34-0000-4000-8000-000000000001\",\"type\":\"stock.reserved\",\"reservation\":{\"orderId\":\"8f7d2a34-0000-4000-8000-000000000002\"}}" })
	void setsAsideAMessageThatWillNeverWork(String body, CapturedOutput output) {
		UUID next = pending();

		String bad = send("stock.reserved", body);
		send("stock.reserved", event("stock.reserved", next));

		eventually(() -> assertThat(statusOf(next)).isEqualTo("AWAITING_PAYMENT"));
		assertThat(bodyOf(this.operator.receive(DEAD, 5000))).isEqualTo(body);
		assertThat(output).contains("goes to the dead letter queue");
		eventually(() -> assertThat(this.trail.saidOf(bad)).singleElement()
			.asString()
			.matches("orders\\.stock DEAD \\w+Exception"));
	}

	// The database out of reach for longer than all the tries of one delivery: the
	// answer goes back to the queue, and is taken in when it is back.
	@Test
	void triesForAsLongAsTheDatabaseIsOutOfReach(CapturedOutput output) {
		UUID order = pending();
		AtomicInteger tries = new AtomicInteger();
		willAnswer((call) -> {
			if (tries.incrementAndGet() <= 5) {
				throw new CannotCreateTransactionException("The database is out of reach");
			}
			return call.callRealMethod();
		}).given(this.stockAnswers).reserved(any(), any());

		String answer = send("stock.reserved", event("stock.reserved", order));

		eventually(() -> assertThat(statusOf(order)).isEqualTo("AWAITING_PAYMENT"));
		assertThat(output).contains("goes back to its queue");
		eventually(() -> assertThat(this.trail.saidOf(answer))
			.contains("orders.stock RETRYING CannotCreateTransactionException", "orders.stock PROCESSED"));
		assertThat(this.operator.receive(DEAD)).isNull();
	}

	private UUID pending() {
		long number = this.orders.order(UUID.randomUUID(), "Ana Lima", 2, 100, "PENDING",
				Instant.now().minusSeconds(60));
		return this.jdbc.sql("SELECT id FROM customer_order WHERE number = ?").param(number).query(UUID.class).single();
	}

	private String statusOf(UUID order) {
		return this.jdbc.sql("SELECT status FROM customer_order WHERE id = ?")
			.param(order)
			.query(String.class)
			.single();
	}

	private String send(String type, String body) {
		String id = UUID.randomUUID().toString();
		this.inventory.send("pedimova.events", type,
				MessageBuilder.withBody(body.getBytes(StandardCharsets.UTF_8))
					.setContentType("application/json")
					.setMessageId(id)
					.build());
		return id;
	}

	private static String bodyOf(Message message) {
		assertThat(message).isNotNull();
		return new String(message.getBody(), StandardCharsets.UTF_8);
	}

	private static String event(String type, UUID order) {
		return """
				{"id":"%s","type":"%s","occurredAt":"2026-12-28T12:00:00Z",
				 "reservation":{"orderId":"%s","orderNumber":1042,"somethingNew":[1]}}
				""".formatted(UUID.randomUUID(), type, order);
	}

	private CachingConnectionFactory connection(String account) {
		CachingConnectionFactory factory = new CachingConnectionFactory(this.rabbit.getHost(),
				this.rabbit.getAmqpPort());
		factory.setVirtualHost("pedimova");
		factory.setUsername(account);
		factory.setPassword(account);
		return factory;
	}

	private static void eventually(ThrowingRunnable assertion) {
		Awaitility.await().atMost(Duration.ofSeconds(10)).untilAsserted(assertion);
	}

}
