package br.com.pedimova.ops;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicLong;
import java.util.function.Consumer;

import org.awaitility.Awaitility;
import org.awaitility.core.ThrowingRunnable;
import org.testcontainers.rabbitmq.RabbitMQContainer;

import org.springframework.amqp.core.Message;
import org.springframework.amqp.core.MessageBuilder;
import org.springframework.amqp.core.MessageBuilderSupport;
import org.springframework.amqp.rabbit.connection.CachingConnectionFactory;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.boot.test.context.TestComponent;
import org.springframework.jdbc.core.simple.JdbcClient;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The other services, played by the tests: each one enters RabbitMQ with its own account.
 */
@TestComponent
public class Platform {

	public static final String TRACE = "4bf92f3577b34da6a3ce929d0e0e4736";

	private static final String[] QUEUES = { "inventory.products", "inventory.orders", "orders.stock",
			"orders.payments", "payments.orders", "notifications.orders", "ops.events" };

	// A person who looks at the queues: no account of the platform may empty one.
	private static final String OPERATOR = "operator";

	private final RabbitMQContainer rabbit;

	private final JdbcClient jdbc;

	Platform(RabbitMQContainer rabbit, JdbcClient jdbc) {
		this.rabbit = rabbit;
		this.jdbc = jdbc;
		rabbitmqctl("add_user", OPERATOR, OPERATOR);
		rabbitmqctl("set_permissions", "-p", "pedimova", OPERATOR, "", "", ".*");
	}

	/** Leaves nothing in the queues nor in the trail. */
	public void startEmpty() {
		as(OPERATOR, (operator) -> operator.execute((channel) -> {
			for (String queue : QUEUES) {
				channel.queuePurge(queue);
				channel.queuePurge(queue + ".dlq");
			}
			return null;
		}));
		this.jdbc.sql("TRUNCATE event, delivery, lab_session, lab_fault").update();
	}

	/** Tells the trail of an event, as the service that sends it does. */
	public void tellTheTrail(UUID id, String type, String body) {
		send("orders", "pedimova.audit", type, message(id.toString(), type, body));
	}

	/** Tells the trail of an event of a session of the lab. */
	public void tellTheTrailOfTheLab(String labSession, UUID id, String type, String body) {
		send("orders", "pedimova.audit", type, ofTheLab(labSession, message(id.toString(), type, body)));
	}

	/** Tells the trail how an event ended in a service, as that service does. */
	public void receipt(UUID event, String queue, String status, String more) {
		send("inventory", "pedimova.audit", "", message(null, "receipt", """
				{"eventId":"%s","queue":"%s","status":"%s","at":"2026-12-29T12:00:01Z"%s}
				""".formatted(event, queue, status, more)));
	}

	/** Sends an event that its service then refuses: it goes to the dead letter queue. */
	public void fail(String messageId, String type, String queue, String body) {
		fail(message(messageId, type, body), type, queue);
	}

	/** The same, of an order of a session of the lab. */
	public void failInTheLab(String labSession, String messageId, String type, String queue, String body) {
		fail(ofTheLab(labSession, message(messageId, type, body)), type, queue);
	}

	private void fail(Message message, String type, String queue) {
		send("orders", "pedimova.events", type, message);
		as(queue.substring(0, queue.indexOf('.')), (service) -> service.execute((channel) -> {
			Awaitility.await().until(() -> channel.messageCount(queue) > 0);
			channel.basicReject(channel.basicGet(queue, false).getEnvelope().getDeliveryTag(), false);
			return null;
		}));
		Awaitility.await().until(() -> waitingIn(queue + ".dlq") > 0);
	}

	/**
	 * Takes the next message of a queue, as its service does; null when there is none.
	 */
	public Message next(String queue) {
		List<Message> taken = new ArrayList<>();
		as(queue.substring(0, queue.indexOf('.')), (service) -> taken.add(service.receive(queue, 2000)));
		return taken.getFirst();
	}

	/** How many messages there are in a queue. */
	public int waitingIn(String queue) {
		AtomicLong waiting = new AtomicLong();
		as(OPERATOR, (operator) -> waiting.set(operator.execute((channel) -> channel.messageCount(queue))));
		return waiting.intValue();
	}

	public void rabbitmqctl(String... command) {
		List<String> all = new ArrayList<>(List.of("rabbitmqctl"));
		all.addAll(Arrays.asList(command));
		try {
			var result = this.rabbit.execInContainer(all.toArray(String[]::new));
			assertThat(result.getExitCode()).as(result.getStderr()).isZero();
		}
		catch (IOException ex) {
			throw new UncheckedIOException(ex);
		}
		catch (InterruptedException ex) {
			Thread.currentThread().interrupt();
			throw new IllegalStateException(ex);
		}
	}

	public static void eventually(ThrowingRunnable assertion) {
		Awaitility.await().atMost(Duration.ofSeconds(10)).untilAsserted(assertion);
	}

	/** An event about an order, with its customer in it. */
	public static String orderEvent(UUID id, String type, long orderNumber) {
		return """
				{"id":"%s","type":"%s","occurredAt":"2026-12-29T12:00:00Z","order":{"id":"%s","number":%d,
				 "items":[],"totalCents":32880,"trackingCode":null,"cancellationReason":null,
				 "customer":{"name":"Ana Lima","email":"ana.lima@example.com"}}}
				""".formatted(id, type, new UUID(0, orderNumber), orderNumber);
	}

	private static Message message(String id, String type, String body) {
		MessageBuilderSupport<Message> message = MessageBuilder.withBody(body.getBytes(StandardCharsets.UTF_8))
			.setContentType("application/json")
			.setType(type)
			.setHeader("traceparent", "00-" + TRACE + "-00f067aa0ba902b7-01");
		if (id != null) {
			message.setMessageId(id);
		}
		return message.build();
	}

	private static Message ofTheLab(String labSession, Message message) {
		message.getMessageProperties().setHeader("baggage", "pedimova.lab=" + labSession);
		return message;
	}

	private void send(String account, String exchange, String key, Message message) {
		as(account, (service) -> service.send(exchange, key, message));
	}

	private void as(String account, Consumer<RabbitTemplate> action) {
		CachingConnectionFactory connection = new CachingConnectionFactory(this.rabbit.getHost(),
				this.rabbit.getAmqpPort());
		connection.setVirtualHost("pedimova");
		connection.setUsername(account);
		connection.setPassword(account);
		try {
			action.accept(new RabbitTemplate(connection));
		}
		finally {
			connection.destroy();
		}
	}

}
