package br.com.pedimova.inventory.domain.service;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.function.IntFunction;

import br.com.pedimova.inventory.PostgresTestConfiguration;
import br.com.pedimova.inventory.Stock;
import br.com.pedimova.inventory.domain.exception.IdempotencyKeyReusedException;
import br.com.pedimova.inventory.domain.exception.InsufficientStockException;
import br.com.pedimova.inventory.domain.model.Account;
import br.com.pedimova.inventory.domain.model.Adjustment;
import br.com.pedimova.inventory.domain.model.AdjustmentType;
import br.com.pedimova.inventory.domain.model.Direction;
import br.com.pedimova.inventory.domain.model.ProductCopy;
import br.com.pedimova.inventory.domain.model.StockMovement;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.transaction.support.TransactionTemplate;

import static org.assertj.core.api.Assertions.assertThat;

/*
 * Many requests at the same instant, each with its own transaction, as in real use. The
 * balance and its history always agree at the end.
 */
@SpringBootTest
@Import(PostgresTestConfiguration.class)
class AdjustmentConcurrencyTests {

	private static final int REQUESTS = 12;

	private static final Account ACCOUNT = new Account("8f7d2a34-0000-4000-8000-000000000003", "Joana Ribeiro");

	@Autowired
	private StockAdjustmentService adjustments;

	@Autowired
	private ProductNewsService productNews;

	@Autowired
	private JdbcClient jdbc;

	@Autowired
	private TransactionTemplate transaction;

	@MockitoBean
	private ProductUse productUse;

	// The history refuses to go, so its triggers rest for this one transaction.
	@AfterEach
	void clean() {
		this.transaction.executeWithoutResult((status) -> {
			this.jdbc.sql("SET LOCAL session_replication_role = replica").update();
			this.jdbc.sql("DELETE FROM stock_movement").update();
			this.jdbc.sql("DELETE FROM stock_item").update();
			this.jdbc.sql("DELETE FROM processed_event").update();
		});
	}

	@Test
	void neverTakesOutMoreThanThereIs() throws Exception {
		UUID product = new Stock(this.jdbc).product("COZ-001", "Garrafa térmica 1 L", 0, 7, 0);

		List<Object> results = atTheSameTime((number) -> () -> this.adjustments.adjust(UUID.randomUUID(),
				new Adjustment(product, AdjustmentType.LOSS, Direction.OUT, 1, "Quebra"), ACCOUNT));

		assertThat(results).filteredOn(StockMovement.class::isInstance).hasSize(7);
		assertThat(results).filteredOn(InsufficientStockException.class::isInstance).hasSize(REQUESTS - 7);
		assertThat(row(product)).containsEntry("physical", 0);
		assertThat(this.jdbc.sql("SELECT available_after FROM stock_movement ORDER BY position")
			.query(Integer.class)
			.list()).containsExactly(6, 5, 4, 3, 2, 1, 0);
	}

	// A double click, or a request repeated while the first is still going: also
	// when the product has no movement yet, and both go to register its use.
	@Test
	void recordsOneMovementForOneKey() throws Exception {
		UUID product = new Stock(this.jdbc).product("COZ-001", "Garrafa térmica 1 L", 0);
		UUID key = UUID.randomUUID();

		List<Object> results = atTheSameTime((number) -> () -> this.adjustments.adjust(key,
				new Adjustment(product, AdjustmentType.ENTRY, Direction.IN, 5, "Compra"), ACCOUNT));

		assertThat(results).hasOnlyElementsOfType(StockMovement.class)
			.extracting((movement) -> ((StockMovement) movement).getId())
			.containsOnly(((StockMovement) results.getFirst()).getId());
		assertThat(row(product)).containsEntry("physical", 5);
	}

	@Test
	void givesAKeyToOneProductOnly() throws Exception {
		Stock stock = new Stock(this.jdbc);
		List<UUID> products = new ArrayList<>();
		for (int number = 0; number < REQUESTS; number++) {
			products.add(stock.product("COZ-0" + number, "Produto " + number, 0));
		}
		UUID key = UUID.randomUUID();

		List<Object> results = atTheSameTime((number) -> () -> this.adjustments.adjust(key,
				new Adjustment(products.get(number), AdjustmentType.ENTRY, Direction.IN, 5, "Compra"), ACCOUNT));

		assertThat(results).filteredOn(StockMovement.class::isInstance).hasSize(1);
		assertThat(results).filteredOn(IdempotencyKeyReusedException.class::isInstance).hasSize(REQUESTS - 1);
		assertThat(this.jdbc.sql("SELECT sum(physical) FROM stock_item").query(Integer.class).single()).isEqualTo(5);
	}

	// The news of a product and an adjustment write the same row: neither loses
	// what the other wrote.
	@Test
	void keepsTheUnitsAndTheNewsThatComeTogether() throws Exception {
		UUID product = new Stock(this.jdbc).product("COZ-001", "Garrafa térmica 1 L", 0, 0, 0);

		List<Object> results = atTheSameTime((number) -> () -> {
			if (number % 2 == 0) {
				return this.adjustments.adjust(UUID.randomUUID(),
						new Adjustment(product, AdjustmentType.ENTRY, Direction.IN, 1, "Compra"), ACCOUNT);
			}
			this.productNews.saved(UUID.randomUUID(),
					new ProductCopy(product, "COZ-001", "Nome " + number, number, true, number));
			return "news";
		});

		assertThat(results).noneMatch(Throwable.class::isInstance);
		assertThat(row(product)).containsEntry("physical", REQUESTS / 2)
			.containsEntry("name", "Nome " + (REQUESTS - 1))
			.containsEntry("minimum_stock", REQUESTS - 1);
	}

	private Map<String, Object> row(UUID product) {
		return this.jdbc.sql("SELECT * FROM stock_item WHERE product_id = ?").param(product).query().singleRow();
	}

	// What each request returned, or the exception it ended with.
	private static List<Object> atTheSameTime(IntFunction<Callable<Object>> request) throws InterruptedException {
		CountDownLatch start = new CountDownLatch(1);
		List<Object> results = new ArrayList<>();
		try (ExecutorService threads = Executors.newFixedThreadPool(REQUESTS)) {
			List<Future<Object>> futures = new ArrayList<>();
			for (int number = 0; number < REQUESTS; number++) {
				Callable<Object> call = request.apply(number);
				futures.add(threads.submit(() -> {
					start.await(10, TimeUnit.SECONDS);
					return call.call();
				}));
			}
			start.countDown();
			for (Future<Object> future : futures) {
				try {
					results.add(future.get());
				}
				catch (ExecutionException ex) {
					results.add(ex.getCause());
				}
			}
		}
		return results;
	}

}
