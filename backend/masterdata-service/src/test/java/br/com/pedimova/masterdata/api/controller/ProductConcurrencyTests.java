package br.com.pedimova.masterdata.api.controller;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.SQLException;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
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
 * Two changes to the same product at the same time, each in a request and a
 * transaction of its own, as two people saving the same screen. Unlike
 * ProductControllerTests, nothing here runs inside a transaction of the test:
 * each request commits what it writes, as in the running service, and the
 * product is removed at the end.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({ PostgresTestConfiguration.class, SecurityTestConfiguration.class })
class ProductConcurrencyTests {

	private static final Duration WAIT = Duration.ofSeconds(20);

	@Autowired
	private MockMvcTester mvc;

	@Autowired
	private JdbcClient jdbc;

	@Autowired
	private DataSource dataSource;

	private UUID id;

	// The table is shared with the other tests of this context, which count on
	// finding it empty.
	@AfterEach
	void removeTheProduct() {
		if (this.id != null) {
			this.jdbc.sql("DELETE FROM product WHERE id = :id").param("id", this.id).update();
		}
	}

	// Both requests read version 0 and pass the check of the service. A lock
	// that the test holds on the row stops both at their UPDATE until both are
	// there; then the lock goes, one of them writes, and the other, over a
	// version that is no longer in the row, is refused without writing.
	@Test
	void keepsOneOfTwoChangesMadeAtTheSameTime() throws Exception {
		this.id = insert();
		ExecutorService requests = Executors.newFixedThreadPool(2);
		try {
			List<Future<Change>> changes;
			try (Connection lock = this.dataSource.getConnection()) {
				lock.setAutoCommit(false);
				try {
					lockTheRow(lock);
					changes = List.of(requests.submit(() -> change("Grampeador de mesa")),
							requests.submit(() -> change("Grampeador de bolso")));
					awaitChangesWaitingForTheRow(2);
				}
				finally {
					lock.rollback();
				}
			}
			Change first = changes.get(0).get(WAIT.toSeconds(), TimeUnit.SECONDS);
			Change second = changes.get(1).get(WAIT.toSeconds(), TimeUnit.SECONDS);

			assertThat(List.of(first.status(), second.status())).containsExactlyInAnyOrder(200, 409);
			Change saved = (first.status() == 200) ? first : second;
			Change refused = (saved == first) ? second : first;
			assertThat(saved.answer()).hasHeader(HttpHeaders.ETAG, "\"1\"")
				.bodyJson()
				.extractingPath("$.name")
				.isEqualTo(saved.name());
			assertThat(refused.answer()).hasStatus(HttpStatus.CONFLICT)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson()
				.extractingPath("$.status")
				.isEqualTo(409);
			assertThat(row()).containsEntry("name", saved.name()).containsEntry("version", 1L);
		}
		finally {
			requests.shutdownNow();
		}
	}

	// A plain read of the row still goes through; a write waits until this
	// transaction ends.
	private void lockTheRow(Connection connection) throws SQLException {
		try (PreparedStatement select = connection.prepareStatement("SELECT id FROM product WHERE id = ? FOR UPDATE")) {
			select.setObject(1, this.id);
			select.execute();
		}
	}

	// A request whose UPDATE waits for the lock has already read the product
	// and passed the check of the version. Each poll is a transaction of its
	// own: PostgreSQL shows the same activity for the whole of a transaction.
	private void awaitChangesWaitingForTheRow(int count) throws InterruptedException {
		Instant deadline = Instant.now().plus(WAIT);
		long waiting = 0;
		while (waiting != count && Instant.now().isBefore(deadline)) {
			Thread.sleep(10);
			waiting = this.jdbc.sql("""
					SELECT count(*) FROM pg_stat_activity
					WHERE wait_event_type = 'Lock' AND query ILIKE 'update product %'
					""").query(Long.class).single();
		}
		assertThat(waiting).as("changes waiting for the row").isEqualTo(count);
	}

	private Change change(String name) {
		MvcTestResult answer = this.mvc.put()
			.uri("/products/{id}", this.id)
			.contentType(MediaType.APPLICATION_JSON)
			.header(HttpHeaders.IF_MATCH, "\"0\"")
			.content("""
					{
					  "sku": "ESC-010",
					  "name": "%s",
					  "description": "Para até 20 folhas",
					  "category": "OFFICE",
					  "priceCents": 2590,
					  "minimumStock": 3
					}
					""".formatted(name))
			.exchange();
		return new Change(name, answer);
	}

	private UUID insert() {
		return this.jdbc.sql("""
				INSERT INTO product (sku, name, description, category, price_cents, minimum_stock)
				VALUES ('ESC-010', 'Grampeador', '', 'OFFICE', 2590, 0)
				RETURNING id
				""").query(UUID.class).single();
	}

	private Map<String, Object> row() {
		return this.jdbc.sql("SELECT name, version FROM product WHERE id = :id")
			.param("id", this.id)
			.query()
			.singleRow();
	}

	// The name a request sent and what it got back.
	private record Change(String name, MvcTestResult answer) {

		int status() {
			return this.answer.getResponse().getStatus();
		}

	}

}
