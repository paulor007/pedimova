package br.com.pedimova.inventory.infrastructure.messaging;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;

import br.com.pedimova.inventory.PostgresTestConfiguration;
import br.com.pedimova.inventory.RabbitTestConfiguration;
import br.com.pedimova.inventory.TrailQueue;
import br.com.pedimova.inventory.domain.service.ProductNewsService;
import org.awaitility.Awaitility;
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
 * From RabbitMQ to the stock, with the queues and the accounts of the platform. The
 * events are sent as the masterdata service sends them, with its account.
 */
@SpringBootTest(properties = { "spring.rabbitmq.listener.simple.auto-startup=true",
		"spring.rabbitmq.listener.simple.retry.initial-interval=20ms",
		"spring.rabbitmq.listener.simple.retry.max-retries=2" })
@Import({ PostgresTestConfiguration.class, RabbitTestConfiguration.class })
@ExtendWith(OutputCaptureExtension.class)
class ProductNewsListenerTests {

	private static final String DEAD = "inventory.products.dlq";

	@Autowired
	private RabbitMQContainer rabbit;

	@Autowired
	private JdbcClient jdbc;

	@Autowired
	private TransactionTemplate transaction;

	@MockitoSpyBean
	private ProductNewsService productNews;

	private CachingConnectionFactory connectionOfMasterdata;

	private RabbitTemplate masterdata;

	private CachingConnectionFactory connectionOfAnOperator;

	private RabbitTemplate operator;

	private TrailQueue trail;

	// No account of a service reads the dead letter queue: that takes a person.
	@BeforeEach
	void connect() throws Exception {
		this.rabbit.execInContainer("rabbitmqctl", "add_user", "operator", "operator");
		this.rabbit.execInContainer("rabbitmqctl", "set_permissions", "-p", "pedimova", "operator", "", "", ".*");
		this.connectionOfMasterdata = connection("masterdata");
		this.masterdata = new RabbitTemplate(this.connectionOfMasterdata);
		this.connectionOfAnOperator = connection("operator");
		this.operator = new RabbitTemplate(this.connectionOfAnOperator);
		this.trail = new TrailQueue(this.operator);
	}

	@AfterEach
	void clean() {
		this.connectionOfMasterdata.destroy();
		this.connectionOfAnOperator.destroy();
		this.jdbc.sql("DELETE FROM processed_event").update();
		this.jdbc.sql("DELETE FROM stock_item").update();
	}

	@Test
	void followsAProductFromItsCreationToItsDeletion() {
		UUID product = UUID.randomUUID();

		send("product.created", event("product.created", product, "Pão de queijo", 0));
		eventually(() -> assertThat(nameOf(product)).isEqualTo("Pão de queijo"));

		send("product.updated", event("product.updated", product, "Pão de queijo mineiro", 1));
		eventually(() -> assertThat(nameOf(product)).isEqualTo("Pão de queijo mineiro"));

		send("product.deleted", event("product.deleted", product, "Pão de queijo mineiro", 1));
		eventually(() -> assertThat(nameOf(product)).isNull());
		assertThat(this.operator.receive(DEAD)).isNull();
	}

	// One bad message does not stop the ones behind it, and is not lost. Its
	// content goes to no log.
	@ParameterizedTest
	@ValueSource(strings = { "Segredo, e não um JSON", "{\"id\":\"Segredo\"}",
			"{\"id\":\"8f7d2a34-0000-4000-8000-000000000001\",\"type\":\"product.created\",\"product\":{\"name\":\"Segredo\"}}",
			"{\"id\":\"8f7d2a34-0000-4000-8000-000000000001\",\"type\":\"product.painted\",\"product\":{\"id\":\"8f7d2a34-0000-4000-8000-000000000002\",\"sku\":\"A\",\"name\":\"Segredo\",\"active\":true,\"minimumStock\":0,\"version\":0}}",
			"{\"id\":\"8f7d2a34-0000-4000-8000-000000000001\",\"type\":\"product.created\",\"product\":{\"id\":\"8f7d2a34-0000-4000-8000-000000000002\",\"sku\":\"A\",\"name\":\"Segredo\",\"active\":true,\"minimumStock\":-1,\"version\":0}}" })
	void setsAsideAMessageThatWillNeverWork(String body, CapturedOutput output) {
		UUID next = UUID.randomUUID();

		send("product.created", body);
		send("product.created", event("product.created", next, "Seguinte", 0));

		eventually(() -> assertThat(nameOf(next)).isEqualTo("Seguinte"));
		Message dead = this.operator.receive(DEAD, 5000);
		assertThat(dead).isNotNull();
		assertThat(new String(dead.getBody(), StandardCharsets.UTF_8)).isEqualTo(body);
		assertThat(output).contains("goes to the dead letter queue").doesNotContain("Segredo");
	}

	// The database out of reach for longer than all the tries of one delivery:
	// the message goes back to the queue, and is taken in when it is back.
	@Test
	void triesForAsLongAsTheDatabaseIsOutOfReach(CapturedOutput output) {
		UUID product = UUID.randomUUID();
		AtomicInteger tries = new AtomicInteger();
		willAnswer((call) -> {
			if (tries.incrementAndGet() <= 5) {
				throw new CannotCreateTransactionException("The database is out of reach");
			}
			return call.callRealMethod();
		}).given(this.productNews).saved(any(), any());

		String id = send("product.created", event("product.created", product, "Persistente", 0));

		eventually(() -> assertThat(nameOf(product)).isEqualTo("Persistente"));
		assertThat(tries).hasValue(6);
		assertThat(output).contains("goes back to its queue");
		eventually(() -> assertThat(this.trail.saidOf(id))
			.contains("inventory.products RETRYING CannotCreateTransactionException", "inventory.products PROCESSED"));
		assertThat(this.operator.receive(DEAD)).isNull();
	}

	// The database stops in the middle of the work: the rollback fails as well, and
	// its failure is the one that arrives.
	@Test
	void triesAgainAfterLosingTheDatabaseHalfway(CapturedOutput output) {
		UUID product = UUID.randomUUID();
		send("product.created", event("product.created", product, "Antes", 0));
		eventually(() -> assertThat(nameOf(product)).isEqualTo("Antes"));

		this.transaction.executeWithoutResult((status) -> {
			this.jdbc.sql("SELECT 1 FROM stock_item WHERE product_id = ? FOR UPDATE")
				.param(product)
				.query(Integer.class)
				.single();
			send("product.updated", event("product.updated", product, "Depois", 1));
			eventually(() -> assertThat(this.jdbc
				.sql("SELECT count(pg_terminate_backend(pid)) FROM pg_stat_activity WHERE wait_event_type = 'Lock'")
				.query(Integer.class)
				.single()).isEqualTo(1));
		});

		eventually(() -> assertThat(nameOf(product)).isEqualTo("Depois"));
		assertThat(output).contains("Application exception overridden by rollback exception")
			.doesNotContain("goes to the dead letter queue");
		assertThat(this.operator.receive(DEAD)).isNull();
	}

	// The work is done, and the word of it finds nowhere to stay: the message comes
	// again, changes nothing more, and the word is given again.
	@Test
	void saysThatItIsDoneEvenIfTheTrailWasNotThere() throws Exception {
		UUID product = UUID.randomUUID();
		rabbitmqctl("delete_queue", "-p", "pedimova", "ops.events");
		String id;
		try {
			id = send("product.created", event("product.created", product, "Sem trilha", 0));
			eventually(() -> assertThat(nameOf(product)).isEqualTo("Sem trilha"));
		}
		finally {
			rabbitmqctl("import_definitions", "/etc/rabbitmq/definitions.json");
		}

		eventually(() -> assertThat(this.trail.saidOf(id)).contains("inventory.products PROCESSED"));
		assertThat(this.jdbc.sql("SELECT count(*) FROM processed_event").query(Integer.class).single()).isEqualTo(1);
		assertThat(this.operator.receive(DEAD)).isNull();
	}

	private void rabbitmqctl(String... command) throws Exception {
		List<String> all = new ArrayList<>(List.of("rabbitmqctl"));
		all.addAll(List.of(command));
		assertThat(this.rabbit.execInContainer(all.toArray(String[]::new)).getExitCode()).isZero();
	}

	private String nameOf(UUID product) {
		return this.jdbc.sql("SELECT name FROM stock_item WHERE product_id = ? AND deleted_at IS NULL")
			.param(product)
			.query(String.class)
			.optional()
			.orElse(null);
	}

	private String send(String type, String body) {
		String id = UUID.randomUUID().toString();
		this.masterdata.send("pedimova.events", type,
				MessageBuilder.withBody(body.getBytes(StandardCharsets.UTF_8))
					.setContentType("application/json")
					.setMessageId(id)
					.build());
		return id;
	}

	private static String event(String type, UUID product, String name, int version) {
		return """
				{"id":"%s","type":"%s","occurredAt":"2026-12-27T12:00:00Z","product":{"id":"%s","sku":"PAO-001",
				 "name":"%s","active":true,"minimumStock":5,"version":%d,"somethingNew":[1]}}
				""".formatted(UUID.randomUUID(), type, product, name, version);
	}

	private CachingConnectionFactory connection(String account) {
		CachingConnectionFactory factory = new CachingConnectionFactory(this.rabbit.getHost(),
				this.rabbit.getAmqpPort());
		factory.setVirtualHost("pedimova");
		factory.setUsername(account);
		factory.setPassword(account);
		return factory;
	}

	private static void eventually(org.awaitility.core.ThrowingRunnable assertion) {
		Awaitility.await().atMost(Duration.ofSeconds(10)).untilAsserted(assertion);
	}

}
