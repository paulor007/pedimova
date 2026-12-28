package br.com.pedimova.inventory.domain.service;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

import br.com.pedimova.inventory.PostgresTestConfiguration;
import br.com.pedimova.inventory.Stock;
import br.com.pedimova.inventory.domain.model.OrderToReserve;
import br.com.pedimova.inventory.domain.model.OrderToReserve.Line;
import br.com.pedimova.inventory.domain.model.ProductCopy;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.support.TransactionTemplate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatExceptionOfType;

/*
 * The copy of the products, whatever way the news come: twice, late or out of order
 * (RN14, RN24). Nothing here runs in a transaction of the test, since the commits are the
 * subject.
 */
@SpringBootTest
@Import(PostgresTestConfiguration.class)
class ProductNewsServiceTests {

	private final UUID id = UUID.randomUUID();

	@Autowired
	private ProductNewsService productNews;

	@Autowired
	private ReservationService reservations;

	@Autowired
	private JdbcClient jdbc;

	@Autowired
	private TransactionTemplate transaction;

	@AfterEach
	void clean() {
		new Stock(this.jdbc).removeAll(this.transaction);
	}

	@Test
	void startsANewProductWithNoUnits() {
		this.productNews.saved(UUID.randomUUID(), copy("COZ-001", 0));

		assertThat(row()).containsEntry("sku", "COZ-001")
			.containsEntry("name", "Garrafa térmica 1 L")
			.containsEntry("minimum_stock", 10)
			.containsEntry("active", true)
			.containsEntry("product_version", 0L)
			.containsEntry("physical", 0)
			.containsEntry("reserved", 0)
			.containsEntry("use_registered_at", null);
	}

	@Test
	void followsTheProductAndKeepsItsUnits() {
		this.productNews.saved(UUID.randomUUID(), copy("COZ-001", 0));
		this.jdbc.sql("UPDATE stock_item SET use_registered_at = now(), physical = 7").update();
		this.reservations.reserve(UUID.randomUUID(),
				new OrderToReserve(UUID.randomUUID(), 1042, List.of(new Line(this.id, 2))));

		this.productNews.saved(UUID.randomUUID(), new ProductCopy(this.id, "COZ-100", "Garrafa 2 L", 3, false, 4));

		assertThat(row()).containsEntry("sku", "COZ-100")
			.containsEntry("name", "Garrafa 2 L")
			.containsEntry("minimum_stock", 3)
			.containsEntry("active", false)
			.containsEntry("physical", 7)
			.containsEntry("reserved", 2);
	}

	// The id of the event decides, and not what is inside it: here the second
	// copy would even look newer.
	@Test
	void takesInEachEventOnce() {
		UUID event = UUID.randomUUID();
		this.productNews.saved(event, copy("COZ-001", 0));

		this.productNews.saved(event, copy("COZ-999", 5));
		this.productNews.deleted(event, copy("COZ-999", 5));

		assertThat(row()).containsEntry("sku", "COZ-001").containsEntry("deleted_at", null);
		assertThat(events()).isEqualTo(1);
	}

	@Test
	void letsLateNewsChangeNothing() {
		this.productNews.saved(UUID.randomUUID(), copy("COZ-003", 3));

		this.productNews.saved(UUID.randomUUID(), copy("COZ-000", 0));
		this.productNews.saved(UUID.randomUUID(), copy("COZ-002", 2));

		assertThat(row()).containsEntry("sku", "COZ-003").containsEntry("product_version", 3L);
	}

	@Test
	void doesNotBringADeletedProductBack() {
		this.productNews.saved(UUID.randomUUID(), copy("COZ-001", 0));
		this.productNews.deleted(UUID.randomUUID(), copy("COZ-001", 0));

		this.productNews.saved(UUID.randomUUID(), copy("COZ-001", 1));

		assertThat(row().get("deleted_at")).isNotNull();
	}

	@Test
	void understandsADeletionThatComesBeforeEverythingElse() {
		this.productNews.deleted(UUID.randomUUID(), copy("COZ-001", 1));

		this.productNews.saved(UUID.randomUUID(), copy("COZ-001", 0));

		assertThat(row().get("deleted_at")).isNotNull();
	}

	// If the change is refused, the event does not count as taken in.
	@Test
	void undoesTheEventWithItsChange() {
		ProductCopy impossible = new ProductCopy(this.id, "COZ-001", "Garrafa", -1, true, 0);

		assertThatExceptionOfType(DataIntegrityViolationException.class)
			.isThrownBy(() -> this.productNews.saved(UUID.randomUUID(), impossible));

		assertThat(events()).isZero();
	}

	// RabbitMQ gives the event to another copy of the service while the first is
	// still at it: the second waits, and then has nothing to do.
	@Test
	void takesInOnceAnEventThatTwoReceiveAtTheSameTime() throws Exception {
		UUID event = UUID.randomUUID();
		CountDownLatch written = new CountDownLatch(1);
		CountDownLatch released = new CountDownLatch(1);
		CompletableFuture<Void> first = CompletableFuture
			.runAsync(() -> this.transaction.executeWithoutResult((status) -> {
				this.productNews.saved(event, copy("COZ-001", 0));
				written.countDown();
				await(released);
			}));
		await(written);

		CompletableFuture<Void> second = CompletableFuture
			.runAsync(() -> this.productNews.saved(event, copy("COZ-999", 5)));
		TimeUnit.MILLISECONDS.sleep(300);
		assertThat(second).isNotDone();
		released.countDown();
		CompletableFuture.allOf(first, second).get(10, TimeUnit.SECONDS);

		assertThat(row()).containsEntry("sku", "COZ-001");
		assertThat(events()).isEqualTo(1);
	}

	private ProductCopy copy(String sku, long version) {
		return new ProductCopy(this.id, sku, "Garrafa térmica 1 L", 10, true, version);
	}

	private Map<String, Object> row() {
		return this.jdbc.sql("SELECT * FROM stock_item WHERE product_id = ?").param(this.id).query().singleRow();
	}

	private int events() {
		return this.jdbc.sql("SELECT count(*) FROM processed_event").query(Integer.class).single();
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
