package br.com.pedimova.notification.infrastructure.messaging;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.UUID;

import br.com.pedimova.notification.PostgresTestConfiguration;
import br.com.pedimova.notification.RabbitTestConfiguration;
import br.com.pedimova.notification.TrailQueue;
import br.com.pedimova.notification.core.tracing.LabSession;
import br.com.pedimova.notification.domain.model.NotificationKind;
import br.com.pedimova.notification.domain.model.OrderNews;
import br.com.pedimova.notification.domain.service.CustomerMail;
import br.com.pedimova.notification.domain.service.MailNotSentException;
import io.opentelemetry.api.trace.Span;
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
import org.springframework.test.context.bean.override.mockito.MockitoBean;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.BDDMockito.willAnswer;

/*
 * From the news of an order in RabbitMQ to the e-mail, with the queues and the accounts
 * of the platform, and pauses made short. The orders are played by the test, with the
 * account of their service, and so is the mail server.
 */
@SpringBootTest(properties = { "spring.rabbitmq.listener.simple.auto-startup=true",
		"spring.rabbitmq.listener.simple.retry.initial-interval=20ms",
		"spring.rabbitmq.listener.simple.retry.max-retries=2",
		"pedimova.notifications.pauses=100ms,200ms,300ms,400ms" })
@Import({ PostgresTestConfiguration.class, RabbitTestConfiguration.class })
class OrderEventListenerTests {

	private static final String TRACE = "4bf92f3577b34da6a3ce929d0e0e4736";

	private final UUID order = UUID.randomUUID();

	// Which news each attempt was about, and in which trace.
	private final List<OrderNews> attempts = Collections.synchronizedList(new ArrayList<>());

	private final List<String> traces = Collections.synchronizedList(new ArrayList<>());

	private final List<String> sessions = Collections.synchronizedList(new ArrayList<>());

	private volatile int failures;

	@MockitoBean
	private CustomerMail customerMail;

	@Autowired
	private RabbitMQContainer rabbit;

	@Autowired
	private JdbcClient jdbc;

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
		willAnswer((call) -> {
			OrderNews news = call.getArgument(0);
			this.attempts.add(news);
			this.traces.add(Span.current().getSpanContext().getTraceId());
			this.sessions.add(LabSession.current());
			if (news.orderId().equals(this.order) && this.failures-- > 0) {
				throw new MailNotSentException("Refused");
			}
			return null;
		}).given(this.customerMail).send(any());
	}

	@AfterEach
	void disconnect() {
		this.connectionOfTheOrders.destroy();
		this.connectionOfAnOperator.destroy();
	}

	@ParameterizedTest
	@CsvSource({ "order.paid, ORDER_PAID", "order.shipped, ORDER_SHIPPED", "order.delivered, ORDER_DELIVERED",
			"order.cancelled, ORDER_CANCELLED" })
	void tellsTheCustomerWhatHappened(String type, NotificationKind kind) {
		send(type, news(type, this.order));

		eventually("SENT 1");
		assertThat(this.attempts).singleElement().satisfies((news) -> {
			assertThat(news.kind()).isEqualTo(kind);
			assertThat(news.orderNumber()).isEqualTo(1042);
			assertThat(news.customerName()).isEqualTo("Ana Lima");
			assertThat(news.customerEmail()).isEqualTo("ana.lima@example.com");
			assertThat(news.totalCents()).isEqualTo(32880);
		});
	}

	// It waits in another queue and comes back, in the trace the order came with.
	@Test
	void triesAgainUntilTheMailIsSent() {
		this.failures = 3;

		String id = send("order.paid", news("order.paid", this.order));

		eventually("SENT 4");
		eventually(() -> assertThat(this.trail.saidOf(id)).containsExactly(
				"notifications.orders RETRYING 1 MailNotSentException",
				"notifications.orders RETRYING 2 MailNotSentException",
				"notifications.orders RETRYING 3 MailNotSentException", "notifications.orders PROCESSED"));
		assertThat(this.attempts).hasSize(4);
		assertThat(this.traces).hasSize(4).containsOnly(TRACE);
	}

	// One that waits does not hold the ones behind it.
	@Test
	void sendsTheOthersWhileOneWaits() {
		this.failures = 1;
		UUID another = UUID.randomUUID();

		send("order.paid", news("order.paid", this.order));
		send("order.paid", news("order.paid", another));

		eventually("SENT 2");
		assertThat(this.attempts).extracting(OrderNews::orderId).containsExactly(this.order, another, this.order);
	}

	// Until RabbitMQ says that it keeps the copy, the message that came is not let go.
	@Test
	void losesNothingWhenTheMessageCannotWait() throws Exception {
		this.failures = 1;
		this.rabbit.execInContainer("rabbitmqctl", "set_policy", "-p", "pedimova", "--apply-to", "queues", "full",
				"^notifications\\.orders\\.retry-1$", "{\"max-length\":0,\"overflow\":\"reject-publish\"}");
		try {
			send("order.paid", news("order.paid", this.order));

			eventually("SENT 2");
			assertThat(this.attempts).hasSize(2);
		}
		finally {
			this.rabbit.execInContainer("rabbitmqctl", "clear_policy", "-p", "pedimova", "full");
		}
	}

	// RN18: after the last attempt the message goes to the dead letter queue, whole. Put
	// back in its queue, it is sent.
	@Test
	void setsTheMessageAsideAfterTheLastAttempt() {
		this.failures = 5;
		String body = news("order.paid", this.order);

		String id = send("order.paid", body);

		eventually("FAILED 5");
		Message dead = this.operator.receive("notifications.orders.dlq", 5000);
		assertThat(dead).isNotNull();
		assertThat(new String(dead.getBody(), StandardCharsets.UTF_8)).isEqualTo(body);
		eventually(() -> assertThat(this.trail.saidOf(id)).hasSize(5)
			.last()
			.isEqualTo("notifications.orders DEAD 5 NotificationGivenUpException"));

		send("order.paid", body);
		eventually("SENT 6");
	}

	// A visitor waits to see it: the shortest pause every time, and the message still
	// says
	// whose it is.
	@Test
	void waitsLittleInTheLab() {
		this.failures = 5;
		long start = System.nanoTime();

		this.orders.send("pedimova.events", "order.paid",
				message(UUID.randomUUID().toString(), news("order.paid", this.order))
					.setHeader("baggage", "pedimova.lab=lab-7f3kq2m5xw4tb6ha")
					.build());

		eventually("FAILED 5");
		// The others would have waited for a second in all.
		assertThat(Duration.ofNanos(System.nanoTime() - start)).isLessThan(Duration.ofMillis(950));
		assertThat(this.sessions).hasSize(5).containsOnly("lab-7f3kq2m5xw4tb6ha");
		Message dead = this.operator.receive("notifications.orders.dlq", 5000);
		assertThat(dead.getMessageProperties().<String>getHeader("baggage"))
			.isEqualTo("pedimova.lab=lab-7f3kq2m5xw4tb6ha");
	}

	// Nothing about an order may come without the customer to tell it to, and what
	// happened may not be a mystery.
	@ParameterizedTest
	@ValueSource(strings = { "Isto não é um JSON", "{\"id\":\"8f7d2a34-0000-4000-8000-000000000001\"}",
			"{\"id\":\"8f7d2a34-0000-4000-8000-000000000001\",\"type\":\"order.paid\",\"occurredAt\":\"2026-12-28T12:00:00Z\",\"order\":{\"id\":\"8f7d2a34-0000-4000-8000-000000000002\",\"number\":1}}",
			"{\"id\":\"8f7d2a34-0000-4000-8000-000000000001\",\"type\":\"order.painted\",\"occurredAt\":\"2026-12-28T12:00:00Z\",\"order\":{\"id\":\"8f7d2a34-0000-4000-8000-000000000002\",\"number\":1,\"totalCents\":1,\"customer\":{\"name\":\"A\",\"email\":\"a@example.com\"}}}" })
	void setsAsideAMessageThatWillNeverWork(String body) {
		String bad = send("order.paid", body);
		send("order.paid", news("order.paid", this.order));

		eventually("SENT 1");
		Message dead = this.operator.receive("notifications.orders.dlq", 5000);
		assertThat(dead).isNotNull();
		assertThat(new String(dead.getBody(), StandardCharsets.UTF_8)).isEqualTo(body);
		assertThat(this.attempts).hasSize(1);
		eventually(() -> assertThat(this.trail.saidOf(bad)).singleElement()
			.asString()
			.matches("notifications\\.orders DEAD \\w+Exception"));
	}

	private static void eventually(ThrowingRunnable assertion) {
		Awaitility.await().atMost(Duration.ofSeconds(10)).untilAsserted(assertion);
	}

	private void eventually(String state) {
		Awaitility.await()
			.atMost(Duration.ofSeconds(15))
			.untilAsserted(() -> assertThat(
					this.jdbc.sql("SELECT status || ' ' || attempts FROM notification WHERE order_id = ?")
						.param(this.order)
						.query(String.class)
						.optional())
				.hasValue(state));
	}

	private static String news(String type, UUID order) {
		return """
				{"id":"%s","type":"%s","occurredAt":"2026-12-28T12:00:00Z",
				 "order":{"id":"%s","number":1042,"items":[],"totalCents":32880,"trackingCode":null,"new":[1],
				 "customer":{"name":"Ana Lima","email":"ana.lima@example.com"},"cancellationReason":%s}}
				""".formatted(UUID.randomUUID(), type, order,
				"order.cancelled".equals(type) ? "\"USER_REQUEST\"" : null);
	}

	private String send(String type, String body) {
		String id = UUID.randomUUID().toString();
		this.orders.send("pedimova.events", type, message(id, body).build());
		return id;
	}

	private static MessageBuilder message(String id, String body) {
		return (MessageBuilder) MessageBuilder.withBody(body.getBytes(StandardCharsets.UTF_8))
			.setContentType("application/json")
			.setMessageId(id)
			.setHeader("traceparent", "00-" + TRACE + "-00f067aa0ba902b7-01");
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
