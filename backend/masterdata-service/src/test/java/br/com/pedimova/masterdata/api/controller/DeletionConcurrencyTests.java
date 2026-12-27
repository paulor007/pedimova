package br.com.pedimova.masterdata.api.controller;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import br.com.pedimova.masterdata.PostgresTestConfiguration;
import br.com.pedimova.masterdata.SecurityTestConfiguration;
import br.com.pedimova.masterdata.domain.exception.NotFoundException;
import br.com.pedimova.masterdata.domain.repository.CustomerRepository;
import br.com.pedimova.masterdata.domain.repository.ProductRepository;
import br.com.pedimova.masterdata.domain.service.CustomerService;
import br.com.pedimova.masterdata.domain.service.ProductService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.transaction.support.TransactionTemplate;

/*
 * A record being used while it is being deleted (RN17). Orders and stock live
 * in other databases, where no foreign key reaches: what keeps an order from
 * pointing to nothing is that the use and the deletion write the same row,
 * and only one of them wins.
 *
 * Each of the first tests holds one side open in a transaction, waits until
 * the other is blocked in the database, and then lets go: there is no clock
 * to win. The last one lets both run free, many times.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({ PostgresTestConfiguration.class, SecurityTestConfiguration.class })
class DeletionConcurrencyTests {

	private static final Duration WAIT = Duration.ofSeconds(20);

	private static final String SKU = "ESC-010";

	private static final String DOCUMENT = "52998224725";

	private static final int ROUNDS = 200;

	private final ExecutorService requests = Executors.newFixedThreadPool(4);

	@Autowired
	private MockMvcTester mvc;

	@Autowired
	private JdbcClient jdbc;

	@Autowired
	private TransactionTemplate transaction;

	@Autowired
	private ProductService products;

	@Autowired
	private CustomerService customers;

	@Autowired
	private ProductRepository productRepository;

	@Autowired
	private CustomerRepository customerRepository;

	// The tables are shared with the other tests of this context. A record in
	// use refuses to go, so its triggers rest for this one transaction.
	@AfterEach
	void removeTheRecords() {
		this.requests.shutdownNow();
		this.transaction.executeWithoutResult((status) -> {
			this.jdbc.sql("SET LOCAL session_replication_role = replica").update();
			this.jdbc.sql("DELETE FROM product").update();
			this.jdbc.sql("DELETE FROM customer").update();
		});
	}

	@Test
	void keepsAProductUsedWhileItWasBeingDeleted() {
		UUID id = insertProduct();

		int status = whileHolding(() -> this.productRepository.markInUse(id), true, () -> delete("/products", id, SKU));

		assertThat(status).isEqualTo(409);
		assertThat(rows("product", id)).isEqualTo(1);
		assertThat(deletionsOf(id)).isZero();
	}

	// The order that comes second learns that the product is gone, and is not
	// written.
	@Test
	void refusesTheUseOfAProductDeletedInTheMeantime() {
		UUID id = insertProduct();

		int status = whileHolding(() -> this.productRepository.deleteUnused(id, 0), true, () -> useOfProduct(id));

		assertThat(status).isEqualTo(404);
		assertThat(rows("product", id)).isZero();
		assertThat(deletionsOf(id)).isEqualTo(1);
	}

	@Test
	void letsAProductBeUsedWhenItsDeletionIsGivenUp() {
		UUID id = insertProduct();

		int status = whileHolding(() -> this.productRepository.deleteUnused(id, 0), false, () -> useOfProduct(id));

		assertThat(status).isEqualTo(204);
		assertThat(rows("product", id)).isEqualTo(1);
		assertThat(deletionsOf(id)).isZero();
	}

	@Test
	void keepsACustomerUsedWhileItWasBeingDeleted() {
		UUID id = insertCustomer();

		int status = whileHolding(() -> this.customerRepository.markInUse(id), true,
				() -> delete("/customers", id, DOCUMENT));

		assertThat(status).isEqualTo(409);
		assertThat(rows("customer", id)).isEqualTo(1);
		assertThat(deletionsOf(id)).isZero();
	}

	@Test
	void refusesTheUseOfACustomerDeletedInTheMeantime() {
		UUID id = insertCustomer();

		int status = whileHolding(() -> this.customerRepository.deleteUnused(id, 0), true,
				() -> use(() -> this.customers.registerUse(id)));

		assertThat(status).isEqualTo(404);
		assertThat(rows("customer", id)).isZero();
		assertThat(deletionsOf(id)).isEqualTo(1);
	}

	// Someone saves the product while another person deletes it: what would go
	// away is no longer what that person read.
	@Test
	void keepsAProductChangedWhileItWasBeingDeleted() {
		UUID id = insertProduct();

		int status = whileHolding(
				() -> this.jdbc.sql("UPDATE product SET name = 'Outro', version = version + 1 WHERE id = :id")
					.param("id", id)
					.update(),
				true, () -> delete("/products", id, SKU));

		assertThat(status).isEqualTo(412);
		assertThat(rows("product", id)).isEqualTo(1);
		assertThat(deletionsOf(id)).isZero();
	}

	@Test
	void recordsOnlyOneOfTwoSimultaneousDeletions() {
		UUID id = insertProduct();

		int status = whileHolding(() -> this.productRepository.deleteUnused(id, 0), true,
				() -> delete("/products", id, SKU));

		assertThat(status).isEqualTo(404);
		assertThat(deletionsOf(id)).isEqualTo(1);
	}

	// A form saved over the product as it was before its first use does not
	// take the use back.
	@Test
	void keepsTheUseWhenAnOlderFormIsSaved() {
		UUID id = insertProduct();

		int status = whileHolding(() -> this.productRepository.markInUse(id), true, () -> save(id));

		assertThat(status).isEqualTo(409);
		assertThat(this.jdbc.sql("SELECT in_use_since IS NOT NULL FROM product WHERE id = :id")
			.param("id", id)
			.query(Boolean.class)
			.single()).isTrue();
	}

	// The connection of the request is cut while it waits: nobody knows how it
	// ended. Asking again is safe, for the use and for the deletion.
	@Test
	void canBeRepeatedAfterAFailureInTheMiddle() {
		UUID used = insertProduct();
		int first = whileHolding(() -> lock(used), false, this::cutTheConnectionThatWaits, () -> useOfProduct(used));
		assertThat(first).isEqualTo(500);
		assertThat(useOfProduct(used)).isEqualTo(204);

		UUID deleted = insertProduct("ESC-011");
		int second = whileHolding(() -> lock(deleted), false, this::cutTheConnectionThatWaits,
				() -> delete("/products", deleted, "ESC-011"));
		assertThat(second).isEqualTo(500);
		assertThat(rows("product", deleted)).isEqualTo(1);
		assertThat(deletionsOf(deleted)).isZero();
		assertThat(delete("/products", deleted, "ESC-011")).isEqualTo(204);
		assertThat(deletionsOf(deleted)).isEqualTo(1);
	}

	// Two orders and two people deleting, all at once: either the product stays
	// and every order may be written, or it goes, once, and none may.
	@Test
	void neverLetsBothHappen() throws Exception {
		int deleted = 0;
		for (int round = 0; round < ROUNDS; round++) {
			String sku = "R-" + round;
			UUID id = insertProduct(sku);
			CyclicBarrier start = new CyclicBarrier(4);
			// The deletion reads before it writes and would always lose: the uses
			// start from 0 to 30 ms later, so that both sides get to win.
			int late = (round % 16) * 2;
			Callable<Integer> use = () -> {
				start.await();
				TimeUnit.MILLISECONDS.sleep(late);
				return useOfProduct(id);
			};
			Callable<Integer> deletion = () -> {
				start.await();
				return delete("/products", id, sku);
			};
			List<Future<Integer>> answers = this.requests.invokeAll(List.of(use, use, deletion, deletion));
			List<Integer> uses = List.of(answers.get(0).get(), answers.get(1).get());
			List<Integer> deletions = List.of(answers.get(2).get(), answers.get(3).get());

			if (rows("product", id) == 1) {
				assertThat(uses).as("round %d", round).containsOnly(204);
				assertThat(deletions).as("round %d", round).containsOnly(409);
				assertThat(deletionsOf(id)).as("round %d", round).isZero();
			}
			else {
				deleted++;
				assertThat(uses).as("round %d", round).containsOnly(404);
				assertThat(deletions).as("round %d", round).containsExactlyInAnyOrder(204, 404);
				assertThat(deletionsOf(id)).as("round %d", round).isEqualTo(1);
			}
		}
		assertThat(deleted).as("rounds won by the deletion").isBetween(1, ROUNDS - 1);
	}

	private int whileHolding(Runnable first, boolean commit, Callable<Integer> second) {
		return whileHolding(first, commit, () -> {
		}, second);
	}

	// Runs the first side and keeps its transaction open; starts the second and
	// waits until it is blocked by the first; then commits or gives up.
	private int whileHolding(Runnable first, boolean commit, Runnable onceBlocked, Callable<Integer> second) {
		Future<Integer> answer = this.transaction.execute((status) -> {
			first.run();
			Future<Integer> blocked = this.requests.submit(second);
			awaitOneWaitingForALock();
			onceBlocked.run();
			if (!commit) {
				status.setRollbackOnly();
			}
			return blocked;
		});
		try {
			return answer.get(WAIT.toSeconds(), TimeUnit.SECONDS);
		}
		catch (Exception ex) {
			throw new IllegalStateException(ex);
		}
	}

	private void awaitOneWaitingForALock() {
		Instant deadline = Instant.now().plus(WAIT);
		int waiting = 0;
		while (waiting != 1 && Instant.now().isBefore(deadline)) {
			waiting = inAnotherConnection("SELECT count(*) FROM pg_stat_activity WHERE wait_event_type = 'Lock'");
		}
		assertThat(waiting).as("requests waiting for the row").isEqualTo(1);
	}

	private void cutTheConnectionThatWaits() {
		int cut = inAnotherConnection("""
				SELECT count(pg_terminate_backend(pid)) FROM pg_stat_activity WHERE wait_event_type = 'Lock'
				""");
		assertThat(cut).isEqualTo(1);
	}

	// PostgreSQL shows the same activity for the whole of a transaction, so the
	// question goes from one that is not the transaction being held.
	private int inAnotherConnection(String count) {
		try {
			return this.requests.submit(() -> this.jdbc.sql(count).query(Integer.class).single())
				.get(WAIT.toSeconds(), TimeUnit.SECONDS);
		}
		catch (Exception ex) {
			throw new IllegalStateException(ex);
		}
	}

	private void lock(UUID id) {
		this.jdbc.sql("SELECT id FROM product WHERE id = :id FOR UPDATE").param("id", id).query(UUID.class).single();
	}

	private int delete(String path, UUID id, String confirmation) {
		return this.mvc.delete()
			.uri(path + "/{id}", id)
			.header(HttpHeaders.IF_MATCH, "\"0\"")
			.header("Deletion-Confirmation", confirmation)
			.exchange()
			.getResponse()
			.getStatus();
	}

	private int save(UUID id) {
		return this.mvc.put()
			.uri("/products/{id}", id)
			.contentType(MediaType.APPLICATION_JSON)
			.header(HttpHeaders.IF_MATCH, "\"0\"")
			.content("""
					{
					  "sku": "ESC-010",
					  "name": "Grampeador de mesa",
					  "description": "",
					  "category": "OFFICE",
					  "priceCents": 2590,
					  "minimumStock": 0
					}
					""")
			.exchange()
			.getResponse()
			.getStatus();
	}

	private int useOfProduct(UUID id) {
		return use(() -> this.products.registerUse(id));
	}

	// The use has no route yet. These are the answers one would give: done, no
	// such record, or a failure that says nothing about how it ended.
	private static int use(Runnable registration) {
		try {
			registration.run();
			return 204;
		}
		catch (NotFoundException ex) {
			return 404;
		}
		catch (RuntimeException ex) {
			return 500;
		}
	}

	private int rows(String table, UUID id) {
		return this.jdbc.sql("SELECT count(*) FROM " + table + " WHERE id = :id")
			.param("id", id)
			.query(Integer.class)
			.single();
	}

	private int deletionsOf(UUID id) {
		return this.jdbc.sql("SELECT count(*) FROM deletion_record WHERE record_id = :id")
			.param("id", id)
			.query(Integer.class)
			.single();
	}

	private UUID insertProduct() {
		return insertProduct(SKU);
	}

	private UUID insertProduct(String sku) {
		return this.jdbc.sql("""
				INSERT INTO product (sku, name, description, category, price_cents, minimum_stock)
				VALUES (:sku, 'Grampeador', '', 'OFFICE', 2590, 0)
				RETURNING id
				""").param("sku", sku).query(UUID.class).single();
	}

	private UUID insertCustomer() {
		return this.jdbc.sql("""
				INSERT INTO customer (kind, name, document, email, phone, postal_code, street, number,
				                      district, city, state)
				VALUES ('PERSON', 'Maria da Silva', :document, 'maria@example.com', '31998765432', '30130010',
				        'Avenida Afonso Pena', '1500', 'Centro', 'Belo Horizonte', 'MG')
				RETURNING id
				""").param("document", DOCUMENT).query(UUID.class).single();
	}

}
