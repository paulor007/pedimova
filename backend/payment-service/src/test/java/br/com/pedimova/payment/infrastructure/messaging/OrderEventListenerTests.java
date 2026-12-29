package br.com.pedimova.payment.infrastructure.messaging;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Map;
import java.util.UUID;

import br.com.pedimova.payment.Payments;
import br.com.pedimova.payment.PostgresTestConfiguration;
import br.com.pedimova.payment.RabbitTestConfiguration;
import br.com.pedimova.payment.TrailQueue;
import org.awaitility.Awaitility;
import org.awaitility.core.ThrowingRunnable;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.testcontainers.rabbitmq.RabbitMQContainer;

import org.springframework.amqp.core.Message;
import org.springframework.amqp.core.MessageBuilder;
import org.springframework.amqp.rabbit.connection.CachingConnectionFactory;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.support.TransactionTemplate;

import static org.assertj.core.api.Assertions.assertThat;

/*
 * From the news of an order in RabbitMQ to its payment, with the queues and the accounts
 * of the platform. The orders are played by the test, with the account of their service.
 */
@SpringBootTest(properties = { "spring.rabbitmq.listener.simple.auto-startup=true",
		"spring.rabbitmq.listener.simple.retry.initial-interval=20ms",
		"spring.rabbitmq.listener.simple.retry.max-retries=2" })
@Import({ PostgresTestConfiguration.class, RabbitTestConfiguration.class })
class OrderEventListenerTests {

	private static final String TRACE = "4bf92f3577b34da6a3ce929d0e0e4736";

	private final UUID order = UUID.randomUUID();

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
	}

	@AfterEach
	void clean() {
		this.connectionOfTheOrders.destroy();
		this.connectionOfAnOperator.destroy();
		new Payments(this.jdbc, this.transaction).removeAll();
	}

	// The calls to the provider come later, in the trace the order came with.
	@Test
	void writesDownThePaymentAnOrderAsksFor() {
		String asked = send("payment.requested", requested("CARD"));

		eventually("AWAITING_PROVIDER");
		eventually(() -> assertThat(this.trail.saidOf(asked)).containsExactly("payments.orders PROCESSED"));
		assertThat(this.jdbc.sql("""
				SELECT concat_ws(' ', order_number, method, amount_cents, card_token, step) FROM payment
				""").query(String.class).single()).isEqualTo("1042 CARD 32880 card_1 CHARGE");
		assertThat(this.jdbc.sql("SELECT trace_parent FROM payment").query(String.class).single())
			.startsWith("00-" + TRACE + "-");
	}

	// It goes from the order to the payment, and from there to whatever the payment
	// tells.
	@Test
	void keepsTheSessionOfTheLabOfTheOrder() {
		send("payment.requested", requested("PIX"), "pedimova.lab=lab-7f3kq2m5xw4tb6ha");

		eventually("AWAITING_PROVIDER");
		assertThat(this.jdbc.sql("SELECT lab_session FROM payment").query(String.class).single())
			.isEqualTo("lab-7f3kq2m5xw4tb6ha");
		this.jdbc.sql("UPDATE payment SET status = 'DECLINED', decline_reason = 'REFUSED'").update();
		assertThat(this.jdbc.sql("SELECT lab_session FROM outbox_event").query(String.class).single())
			.isEqualTo("lab-7f3kq2m5xw4tb6ha");
	}

	@Test
	void ignoresASessionThatIsNone() {
		send("payment.requested", requested("PIX"), "pedimova.lab=lab-7F3K");

		eventually("AWAITING_PROVIDER");
		assertThat(this.jdbc.sql("SELECT count(lab_session) FROM payment").query(Integer.class).single()).isZero();
	}

	@Test
	void cancelsThePaymentOfACancelledOrder() {
		send("payment.requested", requested("PIX"));
		send("order.cancelled", cancelled(", \"paid\": false"));

		eventually("CANCELLED");
	}

	// Written before there were payments: it does not say whether the order was paid.
	@Test
	void understandsACancellationOfTheOldFormat() {
		send("order.cancelled", cancelled(""));
		send("payment.requested", requested("PIX"));

		eventually("CANCELLED");
	}

	@ParameterizedTest
	@ValueSource(strings = { "Isto não é um JSON", "{\"id\":\"8f7d2a34-0000-4000-8000-000000000001\"}",
			"{\"id\":\"8f7d2a34-0000-4000-8000-000000000001\",\"type\":\"payment.requested\",\"order\":{\"id\":\"8f7d2a34-0000-4000-8000-000000000002\",\"number\":1}}",
			"{\"id\":\"8f7d2a34-0000-4000-8000-000000000001\",\"type\":\"order.painted\",\"order\":{\"id\":\"8f7d2a34-0000-4000-8000-000000000002\",\"number\":1}}" })
	void setsAsideAMessageThatWillNeverWork(String body) {
		String bad = send("payment.requested", body);
		send("payment.requested", requested("PIX"));

		eventually("AWAITING_PROVIDER");
		Message dead = this.operator.receive("payments.orders.dlq", 5000);
		assertThat(dead).isNotNull();
		assertThat(new String(dead.getBody(), StandardCharsets.UTF_8)).isEqualTo(body);
		eventually(() -> assertThat(this.trail.saidOf(bad)).singleElement()
			.asString()
			.matches("payments\\.orders DEAD \\w+Exception"));
	}

	private static void eventually(ThrowingRunnable assertion) {
		Awaitility.await().atMost(Duration.ofSeconds(10)).untilAsserted(assertion);
	}

	private void eventually(String status) {
		Awaitility.await()
			.atMost(Duration.ofSeconds(10))
			.untilAsserted(() -> assertThat(this.jdbc.sql("SELECT status FROM payment WHERE order_id = ?")
				.param(this.order)
				.query(String.class)
				.optional()).hasValue(status));
	}

	private String requested(String method) {
		return """
				{"id":"%s","type":"payment.requested","occurredAt":"2026-12-28T12:00:00Z",
				 "order":{"id":"%s","number":1042,"totalCents":32880,"paymentMethod":"%s","cardToken":%s,"new":[1]}}
				""".formatted(UUID.randomUUID(), this.order, method, "CARD".equals(method) ? "\"card_1\"" : null);
	}

	private String cancelled(String more) {
		return """
				{"id":"%s","type":"order.cancelled","occurredAt":"2026-12-28T12:00:00Z",
				 "order":{"id":"%s","number":1042,"items":[]%s}}
				""".formatted(UUID.randomUUID(), this.order, more);
	}

	private String send(String type, String body) {
		return send(type, body, null);
	}

	private String send(String type, String body, String baggage) {
		String id = UUID.randomUUID().toString();
		this.orders.send("pedimova.events", type,
				MessageBuilder.withBody(body.getBytes(StandardCharsets.UTF_8))
					.setContentType("application/json")
					.setMessageId(id)
					.setHeader("traceparent", "00-" + TRACE + "-00f067aa0ba902b7-01")
					.copyHeaders((baggage != null) ? Map.of("baggage", baggage) : Map.of())
					.build());
		return id;
	}

	private CachingConnectionFactory connection(String account) {
		CachingConnectionFactory factory = new CachingConnectionFactory(this.rabbit.getHost(),
				this.rabbit.getAmqpPort());
		factory.setVirtualHost("pedimova");
		factory.setUsername(account);
		factory.setPassword(account);
		return factory;
	}

}
