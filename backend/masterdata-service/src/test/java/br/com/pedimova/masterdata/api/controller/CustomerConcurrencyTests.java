package br.com.pedimova.masterdata.api.controller;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.SQLException;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import javax.sql.DataSource;

import br.com.pedimova.masterdata.PostgresTestConfiguration;
import br.com.pedimova.masterdata.SecurityTestConfiguration;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;

/*
 * Two requests over the same customer at the same time, each in a transaction
 * of its own, as in ProductConcurrencyTests: nothing here runs inside a
 * transaction of the test, each request commits what it writes, and the
 * customer is removed at the end. A connection of the test holds the two
 * requests at their statement until both are there, and then lets them go.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({ PostgresTestConfiguration.class, SecurityTestConfiguration.class })
class CustomerConcurrencyTests {

	private static final Duration WAIT = Duration.ofSeconds(20);

	private static final String DOCUMENT = "52998224725";

	@Autowired
	private MockMvcTester mvc;

	@Autowired
	private JdbcClient jdbc;

	@Autowired
	private DataSource dataSource;

	// The table is shared with the other tests of this context, which count on
	// finding it empty.
	@AfterEach
	void removeTheCustomer() {
		this.jdbc.sql("DELETE FROM customer WHERE document = :document").param("document", DOCUMENT).update();
	}

	// Both requests read version 0 and pass the check of the service; a lock
	// on the row stops both at their UPDATE. When it goes, one of them writes,
	// and @Version refuses the other, over a version no longer in the row.
	// This is the case that the dialect of application.properties fixes.
	@Test
	void keepsOneOfTwoChangesMadeAtTheSameTime() throws Exception {
		UUID id = insert();
		List<Answer> answers = runHeldBack("update customer", (connection) -> lockTheRow(connection, id),
				() -> change(id, "Maria Souza"), () -> change(id, "Maria Lima"));

		assertThat(answers).extracting(Answer::status).containsExactlyInAnyOrder(200, 409);
		Answer saved = answers.stream().filter((answer) -> answer.status() == 200).findFirst().orElseThrow();
		Answer refused = answers.stream().filter((answer) -> answer != saved).findFirst().orElseThrow();
		assertThat(saved.result()).hasHeader(HttpHeaders.ETAG, "\"1\"")
			.bodyJson()
			.extractingPath("$.name")
			.isEqualTo(saved.name());
		assertThat(refused.result()).hasStatus(HttpStatus.CONFLICT)
			.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
			.bodyJson()
			.extractingPath("$.status")
			.isEqualTo(409);
		assertThat(
				this.jdbc.sql("SELECT name, version FROM customer WHERE id = :id").param("id", id).query().singleRow())
			.containsEntry("name", saved.name())
			.containsEntry("version", 1L);
	}

	// Two creations with the same document, which both find free if they look
	// before writing: the unique constraint of the table decides (RN17). The
	// test writes the same document first, in a transaction it does not end,
	// so both INSERTs wait for it; when it is undone, one of them writes and
	// the other gets the error of the constraint, answered with 409.
	@Test
	void keepsOneOfTwoCustomersWithTheSameDocument() throws Exception {
		List<Answer> answers = runHeldBack("insert into customer", this::holdTheDocument, () -> create("Maria Souza"),
				() -> create("Maria Lima"));

		assertThat(answers).extracting(Answer::status).containsExactlyInAnyOrder(201, 409);
		Answer saved = answers.stream().filter((answer) -> answer.status() == 201).findFirst().orElseThrow();
		Answer refused = answers.stream().filter((answer) -> answer != saved).findFirst().orElseThrow();
		assertThat(refused.result()).hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
			.bodyJson()
			.isLenientlyEqualTo("""
					{ "status": 409, "errors": [ { "pointer": "#/document", "code": "Unique" } ] }
					""");
		assertThat(this.jdbc.sql("SELECT name FROM customer WHERE document = :document")
			.param("document", DOCUMENT)
			.query(String.class)
			.list()).containsExactly(saved.name());
	}

	// Holds the two requests back with what hold does in a transaction of the
	// test, waits until both are blocked at the statement, and undoes it.
	private List<Answer> runHeldBack(String statement, Hold hold, Callable<Answer> one, Callable<Answer> other)
			throws Exception {
		ExecutorService requests = Executors.newFixedThreadPool(2);
		try {
			List<Future<Answer>> answers;
			try (Connection connection = this.dataSource.getConnection()) {
				connection.setAutoCommit(false);
				try {
					hold.on(connection);
					answers = List.of(requests.submit(one), requests.submit(other));
					awaitRequestsWaiting(statement, 2);
				}
				finally {
					connection.rollback();
				}
			}
			return List.of(answers.get(0).get(WAIT.toSeconds(), TimeUnit.SECONDS),
					answers.get(1).get(WAIT.toSeconds(), TimeUnit.SECONDS));
		}
		finally {
			requests.shutdownNow();
		}
	}

	// A plain read of the row still goes through; a write waits until the
	// transaction of the test ends.
	private static void lockTheRow(Connection connection, UUID id) throws SQLException {
		try (PreparedStatement select = connection
			.prepareStatement("SELECT id FROM customer WHERE id = ? FOR UPDATE")) {
			select.setObject(1, id);
			select.execute();
		}
	}

	// Another INSERT of the same document waits to know whether this one stays.
	private void holdTheDocument(Connection connection) throws SQLException {
		try (PreparedStatement insert = connection.prepareStatement("""
				INSERT INTO customer (kind, name, document, email, phone, postal_code, street, number,
				                      district, city, state)
				VALUES ('PERSON', 'Maria da Silva', ?, 'maria@example.com', '31998765432', '30130010',
				        'Avenida Afonso Pena', '1500', 'Centro', 'Belo Horizonte', 'MG')
				""")) {
			insert.setString(1, DOCUMENT);
			insert.execute();
		}
	}

	// Each poll is a transaction of its own: PostgreSQL shows the same
	// activity for the whole of a transaction.
	private void awaitRequestsWaiting(String statement, int count) throws InterruptedException {
		Instant deadline = Instant.now().plus(WAIT);
		long waiting = 0;
		while (waiting != count && Instant.now().isBefore(deadline)) {
			Thread.sleep(10);
			waiting = this.jdbc.sql("""
					SELECT count(*) FROM pg_stat_activity
					WHERE wait_event_type = 'Lock' AND query ILIKE :statement
					""").param("statement", statement + " %").query(Long.class).single();
		}
		assertThat(waiting).as("requests waiting at " + statement).isEqualTo(count);
	}

	private Answer change(UUID id, String name) {
		MvcTestResult result = this.mvc.put()
			.uri("/customers/{id}", id)
			.contentType(MediaType.APPLICATION_JSON)
			.header(HttpHeaders.IF_MATCH, "\"0\"")
			.content(customer(name))
			.exchange();
		return new Answer(name, result);
	}

	private Answer create(String name) {
		MvcTestResult result = this.mvc.post()
			.uri("/customers")
			.contentType(MediaType.APPLICATION_JSON)
			.content(customer(name))
			.exchange();
		return new Answer(name, result);
	}

	private static String customer(String name) {
		return """
				{
				  "kind": "PERSON",
				  "name": "%s",
				  "document": "%s",
				  "email": "maria@example.com",
				  "phone": "31998765432",
				  "address": {
				    "postalCode": "30130010",
				    "street": "Avenida Afonso Pena",
				    "number": "1500",
				    "complement": null,
				    "district": "Centro",
				    "city": "Belo Horizonte",
				    "state": "MG"
				  }
				}
				""".formatted(name, DOCUMENT);
	}

	private UUID insert() {
		return this.jdbc.sql("""
				INSERT INTO customer (kind, name, document, email, phone, postal_code, street, number,
				                      district, city, state)
				VALUES ('PERSON', 'Maria da Silva', :document, 'maria@example.com', '31998765432', '30130010',
				        'Avenida Afonso Pena', '1500', 'Centro', 'Belo Horizonte', 'MG')
				RETURNING id
				""").param("document", DOCUMENT).query(UUID.class).single();
	}

	@FunctionalInterface
	private interface Hold {

		void on(Connection connection) throws SQLException;

	}

	// The name a request sent and what it got back.
	private record Answer(String name, MvcTestResult result) {

		int status() {
			return this.result.getResponse().getStatus();
		}

	}

}
