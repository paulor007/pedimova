package br.com.pedimova.order.infrastructure.messaging;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;

import br.com.pedimova.order.Orders;
import br.com.pedimova.order.PostgresTestConfiguration;
import br.com.pedimova.order.RabbitTestConfiguration;
import br.com.pedimova.order.TrailQueue;
import org.awaitility.Awaitility;
import org.awaitility.core.ThrowingRunnable;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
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
 * From an order that waits for its payment to RabbitMQ, and from the news of the payment
 * to the order. The payments are played by the test, with the account of their service.
 */
@SpringBootTest(properties = { "spring.rabbitmq.listener.simple.auto-startup=true",
		"spring.rabbitmq.listener.simple.retry.initial-interval=20ms",
		"spring.rabbitmq.listener.simple.retry.max-retries=2", "pedimova.outbox.scheduled=true",
		"pedimova.outbox.pause=50ms" })
@Import({ PostgresTestConfiguration.class, RabbitTestConfiguration.class })
class PaymentAnswerListenerTests {

	@Autowired
	private RabbitMQContainer rabbit;

	@Autowired
	private JdbcClient jdbc;

	@Autowired
	private TransactionTemplate transaction;

	private CachingConnectionFactory connectionOfThePayments;

	private RabbitTemplate payments;

	private CachingConnectionFactory connectionOfAnOperator;

	private RabbitTemplate operator;

	private TrailQueue trail;

	private Orders orders;

	// No account of a service reads the dead letter queue: that takes a person.
	@BeforeEach
	void connect() throws Exception {
		this.rabbit.execInContainer("rabbitmqctl", "add_user", "operator", "operator");
		this.rabbit.execInContainer("rabbitmqctl", "set_permissions", "-p", "pedimova", "operator", "", "", ".*");
		this.connectionOfThePayments = connection("payments");
		this.payments = new RabbitTemplate(this.connectionOfThePayments);
		this.connectionOfAnOperator = connection("operator");
		this.operator = new RabbitTemplate(this.connectionOfAnOperator);
		this.trail = new TrailQueue(this.operator);
		this.orders = new Orders(this.jdbc, this.transaction);
	}

	@AfterEach
	void clean() {
		while (this.payments.receive("payments.orders", 200) != null) {
			continue;
		}
		this.connectionOfThePayments.destroy();
		this.connectionOfAnOperator.destroy();
		this.orders.removeAll();
	}

	@Test
	void asksForThePaymentOfAnOrder() {
		UUID order = order("AWAITING_PAYMENT");

		Message asked = this.payments.receive("payments.orders", 10_000);

		assertThat(asked).isNotNull();
		assertThat(new String(asked.getBody(), StandardCharsets.UTF_8)).contains("\"payment.requested\"")
			.contains(order.toString())
			.doesNotContain("example.com");
	}

	@ParameterizedTest
	@CsvSource({ "payment.approved,,PAID,", "payment.declined,REFUSED,CANCELLED,PAYMENT_DECLINED",
			"payment.declined,PROVIDER_UNAVAILABLE,CANCELLED,PROVIDER_UNAVAILABLE",
			"payment.expired,,CANCELLED,PAYMENT_EXPIRED" })
	void movesTheOrderOnWithTheAnswer(String type, String declineReason, String status, String cancellationReason) {
		UUID order = order("AWAITING_PAYMENT");

		String answer = send(type, event(type, order, declineReason, null));

		eventually(order, status + ((cancellationReason != null) ? " " + cancellationReason : ""));
		eventually(() -> assertThat(this.trail.saidOf(answer)).containsExactly("orders.payments PROCESSED"));
	}

	@ParameterizedTest
	@ValueSource(booleans = { true, false })
	void writesDownARefund(boolean late) {
		UUID order = order("CANCELLED");

		send("refund.completed", event("refund.completed", order, null, late));

		eventually(order, "CANCELLED INSUFFICIENT_STOCK 2026-12-28 12:00:00 200 " + late);
	}

	// One bad message does not stop the ones behind it, and is not lost.
	@ParameterizedTest
	@ValueSource(strings = { "Isto não é um JSON", "{\"id\":\"8f7d2a34-0000-4000-8000-000000000001\"}",
			"{\"id\":\"8f7d2a34-0000-4000-8000-000000000001\",\"type\":\"payment.painted\",\"occurredAt\":\"2026-12-28T12:00:00Z\",\"payment\":{\"orderId\":\"8f7d2a34-0000-4000-8000-000000000002\"}}",
			"{\"id\":\"8f7d2a34-0000-4000-8000-000000000001\",\"type\":\"payment.declined\",\"occurredAt\":\"2026-12-28T12:00:00Z\",\"payment\":{\"orderId\":\"8f7d2a34-0000-4000-8000-000000000002\"}}" })
	void setsAsideAMessageThatWillNeverWork(String body) {
		UUID next = order("AWAITING_PAYMENT");

		String bad = send("payment.approved", body);
		send("payment.approved", event("payment.approved", next, null, null));

		eventually(next, "PAID");
		Message dead = this.operator.receive("orders.payments.dlq", 5000);
		assertThat(dead).isNotNull();
		assertThat(new String(dead.getBody(), StandardCharsets.UTF_8)).isEqualTo(body);
		eventually(() -> assertThat(this.trail.saidOf(bad)).singleElement()
			.asString()
			.matches("orders\\.payments DEAD \\w+Exception"));
	}

	private UUID order(String status) {
		long number = this.orders.order(UUID.randomUUID(), "Ana Lima", 2, 100, status, Instant.now().minusSeconds(60));
		return this.jdbc.sql("SELECT id FROM customer_order WHERE number = ?").param(number).query(UUID.class).single();
	}

	private static void eventually(ThrowingRunnable assertion) {
		Awaitility.await().atMost(Duration.ofSeconds(10)).untilAsserted(assertion);
	}

	private void eventually(UUID order, String state) {
		Awaitility.await().atMost(Duration.ofSeconds(10)).untilAsserted(() -> assertThat(this.jdbc.sql("""
				SELECT concat_ws(' ', status, cancellation_reason, to_char(refunded_at AT TIME ZONE 'UTC',
				    'YYYY-MM-DD HH24:MI:SS'), refunded_cents, CASE refund_late WHEN true THEN 'true'
				    WHEN false THEN 'false' END)
				FROM customer_order WHERE id = ?
				""").param(order).query(String.class).single()).isEqualTo(state));
	}

	// As the payment service writes it, with everything it has.
	private static String event(String type, UUID order, String declineReason, Boolean late) {
		return """
				{"id":"%s","type":"%s","occurredAt":"2026-12-28T12:00:00Z",
				 "payment":{"id":"%s","orderId":"%s","orderNumber":1042,"amountCents":200,"declineReason":%s,"late":%s}}
				""".formatted(UUID.randomUUID(), type, UUID.randomUUID(), order,
				(declineReason != null) ? "\"" + declineReason + "\"" : null, late);
	}

	private String send(String type, String body) {
		String id = UUID.randomUUID().toString();
		this.payments.send("pedimova.events", type,
				MessageBuilder.withBody(body.getBytes(StandardCharsets.UTF_8))
					.setContentType("application/json")
					.setMessageId(id)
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
