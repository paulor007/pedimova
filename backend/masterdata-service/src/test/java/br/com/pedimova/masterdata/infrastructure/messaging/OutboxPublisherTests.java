package br.com.pedimova.masterdata.infrastructure.messaging;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

import br.com.pedimova.masterdata.PostgresTestConfiguration;
import br.com.pedimova.masterdata.RabbitTestConfiguration;
import io.opentelemetry.api.OpenTelemetry;
import io.opentelemetry.api.trace.Span;
import io.opentelemetry.context.Scope;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.testcontainers.rabbitmq.RabbitMQContainer;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import org.springframework.amqp.core.Message;
import org.springframework.amqp.core.MessageDeliveryMode;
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
 * From the outbox to RabbitMQ, with the queues and the accounts of the platform. The
 * tests read the queue as the inventory service does, with its account.
 */
@SpringBootTest
@Import({ PostgresTestConfiguration.class, RabbitTestConfiguration.class })
@ExtendWith(OutputCaptureExtension.class)
class OutboxPublisherTests {

	private static final String QUEUE = "inventory.products";

	@Autowired
	private OutboxPublisher outboxPublisher;

	@Autowired
	private JdbcClient jdbc;

	@Autowired
	private TransactionTemplate transactionTemplate;

	@Autowired
	private CachingConnectionFactory connectionOfTheService;

	@Autowired
	private RabbitMQContainer rabbit;

	@Autowired
	private JsonMapper jsonMapper;

	@Autowired
	private OpenTelemetry openTelemetry;

	private CachingConnectionFactory connectionOfTheInventory;

	private RabbitTemplate inventory;

	@BeforeEach
	void startWithNothingWaiting() {
		this.connectionOfTheInventory = new CachingConnectionFactory(this.rabbit.getHost(), this.rabbit.getAmqpPort());
		this.connectionOfTheInventory.setVirtualHost("pedimova");
		this.connectionOfTheInventory.setUsername("inventory");
		this.connectionOfTheInventory.setPassword("inventory");
		this.inventory = new RabbitTemplate(this.connectionOfTheInventory);
		this.jdbc.sql("DELETE FROM outbox_event").update();
		received();
	}

	@AfterEach
	void clean() {
		this.jdbc.sql("DELETE FROM product").update();
		this.jdbc.sql("DELETE FROM outbox_event").update();
		this.connectionOfTheInventory.destroy();
	}

	@Test
	void sendsEachEventWithItsIdAndItsProduct() {
		UUID event = waiting("product.created", "Pão de queijo");

		this.outboxPublisher.publishWaiting();

		Message message = received().getFirst();
		assertThat(message.getMessageProperties().getMessageId()).isEqualTo(event.toString());
		assertThat(message.getMessageProperties().getType()).isEqualTo("product.created");
		assertThat(message.getMessageProperties().getReceivedRoutingKey()).isEqualTo("product.created");
		assertThat(message.getMessageProperties().getContentType()).isEqualTo("application/json");
		assertThat(message.getMessageProperties().getReceivedDeliveryMode()).isEqualTo(MessageDeliveryMode.PERSISTENT);
		JsonNode body = this.jsonMapper.readTree(message.getBody());
		assertThat(body.propertyNames()).containsExactlyInAnyOrder("id", "type", "occurredAt", "product");
		assertThat(body.get("id").asString()).isEqualTo(event.toString());
		assertThat(body.get("occurredAt").asString()).matches("\\d{4}-\\d\\d-\\d\\dT.*Z");
		assertThat(body.get("product").get("name").asString()).isEqualTo("Pão de queijo");
		assertThat(stillWaiting()).isZero();
	}

	@Test
	void sendsEachEventOnce() {
		waiting("product.created", "Um");

		this.outboxPublisher.publishWaiting();
		this.outboxPublisher.publishWaiting();

		assertThat(received()).hasSize(1);
	}

	@Test
	void sendsInOrderHoweverManyWait() {
		List<UUID> events = new ArrayList<>();
		for (int number = 0; number < OutboxPublisher.BATCH * 2 + 5; number++) {
			events.add(waiting("product.updated", "Produto " + number));
		}

		this.outboxPublisher.publishWaiting();

		assertThat(received()).extracting((message) -> UUID.fromString(message.getMessageProperties().getMessageId()))
			.containsExactlyElementsOf(events);
		assertThat(stillWaiting()).isZero();
	}

	// By then the request may have ended, and the thread is another.
	@Test
	void sendsAnEventInTheTraceOfTheChangeItTells() {
		Span request = this.openTelemetry.getTracer("test").spanBuilder("request").startSpan();
		try (Scope scope = request.makeCurrent()) {
			this.transactionTemplate.executeWithoutResult((status) -> change());
		}
		request.end();

		this.outboxPublisher.publishWaiting();

		Message message = received().getFirst();
		assertThat(message.getMessageProperties().<String>getHeader("traceparent"))
			.startsWith("00-" + request.getSpanContext().getTraceId() + "-");
		assertThat(new String(message.getBody(), StandardCharsets.UTF_8)).doesNotContain("trace");
	}

	// RabbitMQ stops in the middle of the day: the events wait, the log says so
	// once, and they go when it is back.
	@Test
	void keepsTheEventsWhileRabbitIsDown(CapturedOutput output) throws Exception {
		waiting("product.created", "Um");
		rabbitmqctl("stop_app");
		try {
			this.outboxPublisher.publishWaiting();
			this.outboxPublisher.publishWaiting();
			assertThat(stillWaiting()).isEqualTo(1);
			assertThat(output.getOut().split("wait in the outbox")).hasSize(2);
		}
		finally {
			rabbitmqctl("start_app");
			rabbitmqctl("await_startup");
		}

		this.outboxPublisher.publishWaiting();

		assertThat(received()).hasSize(1);
		assertThat(stillWaiting()).isZero();
		assertThat(output).contains("are being published again");
	}

	// Without a queue to take it, RabbitMQ would accept the event and drop it.
	@Test
	void keepsAnEventThatNoQueueTakes() throws Exception {
		UUID event = waiting("product.created", "Um");
		rabbitmqctl("delete_queue", "-p", "pedimova", QUEUE);
		try {
			this.outboxPublisher.publishWaiting();
			assertThat(stillWaiting()).isEqualTo(1);
		}
		finally {
			rabbitmqctl("import_definitions", "/etc/rabbitmq/definitions.json");
		}

		this.outboxPublisher.publishWaiting();

		assertThat(received()).extracting((message) -> message.getMessageProperties().getMessageId())
			.containsExactly(event.toString());
	}

	// The same event, with the trace it belongs to: Jaeger opens it by that.
	@Test
	void givesTheTrailACopyOfEachEvent() {
		inTheTrail();
		Span request = this.openTelemetry.getTracer("test").spanBuilder("request").startSpan();
		try (Scope scope = request.makeCurrent()) {
			this.transactionTemplate.executeWithoutResult((status) -> change());
		}
		request.end();

		this.outboxPublisher.publishWaiting();

		Message told = received().getFirst();
		Message copy = inTheTrail().getFirst();
		assertThat(copy.getBody()).isEqualTo(told.getBody());
		assertThat(copy.getMessageProperties().getMessageId()).isEqualTo(told.getMessageProperties().getMessageId());
		assertThat(copy.getMessageProperties().getType()).isEqualTo(told.getMessageProperties().getType());
		assertThat(copy.getMessageProperties().<String>getHeader("traceparent"))
			.startsWith("00-" + request.getSpanContext().getTraceId() + "-");
	}

	// It goes again to the services, which know it by its id.
	@Test
	void keepsAnEventThatTheTrailDoesNotTake() throws Exception {
		UUID event = waiting("product.created", "Um");
		rabbitmqctl("delete_queue", "-p", "pedimova", "ops.events");
		try {
			this.outboxPublisher.publishWaiting();
			assertThat(stillWaiting()).isEqualTo(1);
		}
		finally {
			rabbitmqctl("import_definitions", "/etc/rabbitmq/definitions.json");
		}

		this.outboxPublisher.publishWaiting();

		assertThat(stillWaiting()).isZero();
		assertThat(received()).hasSize(2)
			.allSatisfy(
					(message) -> assertThat(message.getMessageProperties().getMessageId()).isEqualTo(event.toString()));
		assertThat(inTheTrail()).singleElement()
			.satisfies(
					(message) -> assertThat(message.getMessageProperties().getMessageId()).isEqualTo(event.toString()));
	}

	// Two copies of the service: what one is sending, the other leaves alone.
	@Test
	void leavesAloneWhatAnotherCopyOfTheServiceIsSending() throws Exception {
		waiting("product.created", "Um");
		CountDownLatch taken = new CountDownLatch(1);
		CountDownLatch released = new CountDownLatch(1);
		Thread another = Thread.ofVirtual().start(() -> this.transactionTemplate.executeWithoutResult((status) -> {
			this.jdbc.sql("SELECT id FROM outbox_event FOR UPDATE").query().listOfRows();
			taken.countDown();
			await(released);
		}));
		await(taken);

		this.outboxPublisher.publishWaiting();

		assertThat(received()).isEmpty();
		released.countDown();
		another.join();
		this.outboxPublisher.publishWaiting();
		assertThat(received()).hasSize(1);
	}

	private UUID waiting(String type, String name) {
		return this.jdbc.sql("""
				INSERT INTO outbox_event (type, product) VALUES (:type, jsonb_build_object('name', :name::text))
				RETURNING id
				""").param("type", type).param("name", name).query(UUID.class).single();
	}

	// Its event is written by the database.
	private void change() {
		this.jdbc
			.sql("""
					INSERT INTO product (sku, name, description, category, price_cents, minimum_stock) VALUES ('ESC-010', 'Grampeador', '', 'OFFICE', 2590, 0)
					""")
			.update();
	}

	private int stillWaiting() {
		return this.jdbc.sql("SELECT count(*) FROM outbox_event WHERE published_at IS NULL")
			.query(Integer.class)
			.single();
	}

	private List<Message> received() {
		List<Message> messages = new ArrayList<>();
		Message message = this.inventory.receive(QUEUE);
		while (message != null) {
			messages.add(message);
			message = this.inventory.receive(QUEUE);
		}
		return messages;
	}

	// As the service of the trail reads it, with its account.
	private List<Message> inTheTrail() {
		CachingConnectionFactory connection = new CachingConnectionFactory(this.rabbit.getHost(),
				this.rabbit.getAmqpPort());
		connection.setVirtualHost("pedimova");
		connection.setUsername("ops");
		connection.setPassword("ops");
		try {
			RabbitTemplate ops = new RabbitTemplate(connection);
			List<Message> messages = new ArrayList<>();
			Message message = ops.receive("ops.events");
			while (message != null) {
				messages.add(message);
				message = ops.receive("ops.events");
			}
			return messages;
		}
		finally {
			connection.destroy();
		}
	}

	private void rabbitmqctl(String... command) throws IOException, InterruptedException {
		List<String> all = new ArrayList<>(List.of("rabbitmqctl"));
		all.addAll(List.of(command));
		var result = this.rabbit.execInContainer(all.toArray(String[]::new));
		assertThat(result.getExitCode()).as(result.getStderr()).isZero();
		this.connectionOfTheService.resetConnection();
		this.connectionOfTheInventory.resetConnection();
	}

	private static void await(CountDownLatch latch) {
		try {
			assertThat(latch.await(10, TimeUnit.SECONDS)).isTrue();
		}
		catch (InterruptedException ex) {
			throw new IllegalStateException(ex);
		}
	}

}
