package br.com.pedimova.inventory.infrastructure.messaging;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.UUID;

import br.com.pedimova.inventory.PostgresTestConfiguration;
import br.com.pedimova.inventory.RabbitTestConfiguration;
import br.com.pedimova.inventory.TrailQueue;
import br.com.pedimova.inventory.Stock;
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
import org.springframework.transaction.support.TransactionTemplate;

import static org.assertj.core.api.Assertions.assertThat;

/*
 * From an order in RabbitMQ to the answer of the stock, with the queues and the accounts
 * of the platform. The events are sent as the order service sends them, with its account.
 */
@SpringBootTest(properties = { "spring.rabbitmq.listener.simple.auto-startup=true",
		"spring.rabbitmq.listener.simple.retry.initial-interval=20ms",
		"spring.rabbitmq.listener.simple.retry.max-retries=2", "pedimova.outbox.scheduled=true",
		"pedimova.outbox.pause=50ms" })
@Import({ PostgresTestConfiguration.class, RabbitTestConfiguration.class })
@ExtendWith(OutputCaptureExtension.class)
class OrderNewsListenerTests {

	private static final String DEAD = "inventory.orders.dlq";

	@Autowired
	private RabbitMQContainer rabbit;

	@Autowired
	private JdbcClient jdbc;

	@Autowired
	private TransactionTemplate transaction;

	private CachingConnectionFactory connectionOfTheOrders;

	private RabbitTemplate orders;

	private CachingConnectionFactory connectionOfAnOperator;

	private RabbitTemplate operator;

	private TrailQueue trail;

	private UUID thermos;

	// No account of a service reads the dead letter queue: that takes a person.
	@BeforeEach
	void connect() throws Exception {
		this.rabbit.execInContainer("rabbitmqctl", "add_user", "operator", "operator");
		this.rabbit.execInContainer("rabbitmqctl", "set_permissions", "-p", "pedimova", "operator", "", "", ".*");
		this.connectionOfTheOrders = connection("orders");
		this.orders = new RabbitTemplate(this.connectionOfTheOrders);
		this.connectionOfAnOperator = connection("operator");
		this.operator = new RabbitTemplate(this.connectionOfAnOperator);
		this.trail = new TrailQueue(this.operator);
		this.thermos = new Stock(this.jdbc).product("COZ-001", "Garrafa térmica 1 L", 0, 5, 0);
	}

	@AfterEach
	void clean() {
		this.connectionOfTheOrders.destroy();
		this.connectionOfAnOperator.destroy();
		new Stock(this.jdbc).removeAll(this.transaction);
	}

	@Test
	void answersAnOrderAndGivesBackWhatItHeld() {
		UUID order = UUID.randomUUID();

		send("order.created", event("order.created", order, this.thermos, 3));

		assertThat(bodyOf(this.orders.receive("orders.stock", 10_000))).contains("\"stock.reserved\"")
			.contains(order.toString());
		assertThat(reserved()).isEqualTo(3);

		String cancelled = send("order.cancelled", event("order.cancelled", order, this.thermos, 3));
		eventually(() -> assertThat(reserved()).isZero());
		eventually(() -> assertThat(this.trail.saidOf(cancelled)).containsExactly("inventory.orders PROCESSED"));
	}

	@Test
	void letsGoWhatWasShipped() {
		UUID order = UUID.randomUUID();
		send("order.created", event("order.created", order, this.thermos, 3));
		assertThat(this.orders.receive("orders.stock", 10_000)).isNotNull();

		send("order.shipped", event("order.shipped", order, this.thermos, 3));

		eventually(() -> assertThat(reserved()).isZero());
		assertThat(this.jdbc.sql("SELECT physical FROM stock_item WHERE product_id = ?")
			.param(this.thermos)
			.query(Integer.class)
			.single()).isEqualTo(2);
	}

	@Test
	void saysThatThereIsNotEnough() {
		UUID order = UUID.randomUUID();

		send("order.created", event("order.created", order, this.thermos, 6));

		assertThat(bodyOf(this.orders.receive("orders.stock", 10_000))).contains("\"stock.rejected\"")
			.contains(order.toString());
		assertThat(reserved()).isZero();
	}

	// One bad message does not stop the ones behind it, and is not lost.
	@ParameterizedTest
	@ValueSource(strings = { "Isto não é um JSON", "{\"id\":\"8f7d2a34-0000-4000-8000-000000000001\"}",
			"{\"id\":\"8f7d2a34-0000-4000-8000-000000000001\",\"type\":\"order.created\",\"order\":{\"id\":\"8f7d2a34-0000-4000-8000-000000000002\",\"number\":1,\"items\":[]}}",
			"{\"id\":\"8f7d2a34-0000-4000-8000-000000000001\",\"type\":\"order.created\",\"order\":{\"id\":\"8f7d2a34-0000-4000-8000-000000000002\",\"number\":1,\"items\":[{\"productId\":\"8f7d2a34-0000-4000-8000-000000000003\",\"quantity\":0}]}}",
			"{\"id\":\"8f7d2a34-0000-4000-8000-000000000001\",\"type\":\"order.painted\",\"order\":{\"id\":\"8f7d2a34-0000-4000-8000-000000000002\",\"number\":1,\"items\":[]}}" })
	void setsAsideAMessageThatWillNeverWork(String body, CapturedOutput output) {
		String bad = send("order.created", body);
		send("order.created", event("order.created", UUID.randomUUID(), this.thermos, 1));

		eventually(() -> assertThat(reserved()).isEqualTo(1));
		assertThat(bodyOf(this.operator.receive(DEAD, 5000))).isEqualTo(body);
		assertThat(output).contains("goes to the dead letter queue");
		eventually(() -> assertThat(this.trail.saidOf(bad)).singleElement()
			.asString()
			.matches("inventory\\.orders DEAD \\w+Exception"));
		this.orders.receive("orders.stock", 5000);
	}

	private int reserved() {
		return this.jdbc.sql("SELECT reserved FROM stock_item WHERE product_id = ?")
			.param(this.thermos)
			.query(Integer.class)
			.single();
	}

	private String send(String type, String body) {
		String id = UUID.randomUUID().toString();
		this.orders.send("pedimova.events", type,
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

	private static String event(String type, UUID order, UUID product, int quantity) {
		return """
				{"id":"%s","type":"%s","occurredAt":"2026-12-28T12:00:00Z","order":{"id":"%s","number":1042,
				 "items":[{"productId":"%s","quantity":%d}],"somethingNew":[1]}}
				""".formatted(UUID.randomUUID(), type, order, product, quantity);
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
