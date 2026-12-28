package br.com.pedimova.inventory.domain.service;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.function.IntConsumer;

import br.com.pedimova.inventory.PostgresTestConfiguration;
import br.com.pedimova.inventory.Stock;
import br.com.pedimova.inventory.domain.exception.InsufficientStockException;
import br.com.pedimova.inventory.domain.model.Account;
import br.com.pedimova.inventory.domain.model.Adjustment;
import br.com.pedimova.inventory.domain.model.AdjustmentType;
import br.com.pedimova.inventory.domain.model.Direction;
import br.com.pedimova.inventory.domain.model.OrderToReserve;
import br.com.pedimova.inventory.domain.model.OrderToReserve.Line;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.RepeatedTest;
import org.junit.jupiter.api.Test;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.support.TransactionTemplate;

import static org.assertj.core.api.Assertions.assertThat;

/*
 * The news of many orders at the same instant, as with more than one copy of the service.
 * RabbitMQ gives them one at a time to each copy.
 */
@SpringBootTest
@Import(PostgresTestConfiguration.class)
class ReservationConcurrencyTests {

	private static final int ORDERS = 12;

	@Autowired
	private ReservationService reservations;

	@Autowired
	private StockAdjustmentService adjustments;

	@Autowired
	private JdbcClient jdbc;

	@Autowired
	private TransactionTemplate transaction;

	private Stock stock;

	private UUID thermos;

	private UUID blender;

	@BeforeEach
	void twoProducts() {
		this.stock = new Stock(this.jdbc);
		this.thermos = this.stock.product("COZ-001", "Garrafa térmica 1 L", 0, 7, 0);
		this.blender = this.stock.product("ELE-002", "Liquidificador 900 W", 0, 100, 0);
	}

	@AfterEach
	void clean() {
		this.stock.removeAll(this.transaction);
	}

	// Half of the orders have the products the other way round: each would wait for
	// what the other holds, if the rows were not always taken in one sequence.
	@Test
	void givesTheLastUnitsToAsManyOrdersAsTheyReach() throws Exception {
		Line one = new Line(this.thermos, 1);
		Line other = new Line(this.blender, 1);

		List<Throwable> failures = atTheSameTime((number) -> this.reservations.reserve(UUID.randomUUID(),
				order(UUID.randomUUID(), (number % 2 == 0) ? List.of(one, other) : List.of(other, one))));

		assertThat(failures).isEmpty();
		assertThat(reserved(this.thermos)).isEqualTo(7);
		assertThat(reserved(this.blender)).isEqualTo(7);
		assertThat(statuses("ACTIVE")).isEqualTo(7);
		assertThat(statuses("REJECTED")).isEqualTo(ORDERS - 7);
	}

	// A person takes units out while the orders take them: together, never more
	// than there are.
	@Test
	void sharesTheUnitsWithTheAdjustments() throws Exception {
		Account account = new Account("8f7d2a34-0000-4000-8000-000000000003", "Joana Ribeiro");

		List<Throwable> failures = atTheSameTime((number) -> {
			if (number % 2 == 0) {
				this.reservations.reserve(UUID.randomUUID(),
						order(UUID.randomUUID(), List.of(new Line(this.thermos, 1))));
			}
			else {
				this.adjustments.adjust(UUID.randomUUID(),
						new Adjustment(this.thermos, AdjustmentType.LOSS, Direction.OUT, 1, "Quebra"), account);
			}
		});

		assertThat(failures).allMatch(InsufficientStockException.class::isInstance);
		assertThat(failures.size() + statuses("REJECTED")).isEqualTo(ORDERS - 7);
		assertThat(available(this.thermos)).isZero();
		assertThat(this.jdbc.sql("SELECT available_after FROM stock_movement ORDER BY position")
			.query(Integer.class)
			.list()).containsExactly(6, 5, 4, 3, 2, 1, 0);
	}

	// The order and its cancellation, each several times and all together: whichever
	// comes first, nothing stays held.
	@RepeatedTest(5)
	void endsWithNothingHeldForACancelledOrder() throws Exception {
		OrderToReserve order = order(UUID.randomUUID(), List.of(new Line(this.thermos, 2), new Line(this.blender, 2)));

		List<Throwable> failures = atTheSameTime((number) -> {
			if (number % 2 == 0) {
				this.reservations.reserve(UUID.randomUUID(), order);
			}
			else {
				this.reservations.cancel(UUID.randomUUID(), order.id(), order.number());
			}
		});

		assertThat(failures).isEmpty();
		assertThat(reserved(this.thermos)).isZero();
		assertThat(reserved(this.blender)).isZero();
		assertThat(statuses("ACTIVE")).isZero();
		assertThat(this.jdbc.sql("SELECT count(*) FROM stock_movement").query(Integer.class).single()).isIn(0, 4);
	}

	// RabbitMQ gives the same event to two copies of the service.
	@Test
	void takesOneEventOnce() throws Exception {
		UUID event = UUID.randomUUID();
		OrderToReserve order = order(UUID.randomUUID(), List.of(new Line(this.thermos, 2)));

		List<Throwable> failures = atTheSameTime((number) -> this.reservations.reserve(event, order));

		assertThat(failures).isEmpty();
		assertThat(reserved(this.thermos)).isEqualTo(2);
	}

	private static OrderToReserve order(UUID id, List<Line> lines) {
		return new OrderToReserve(id, 1042, lines);
	}

	private int reserved(UUID product) {
		return this.jdbc.sql("SELECT reserved FROM stock_item WHERE product_id = ?")
			.param(product)
			.query(Integer.class)
			.single();
	}

	private int available(UUID product) {
		return this.jdbc.sql("SELECT available FROM stock_item WHERE product_id = ?")
			.param(product)
			.query(Integer.class)
			.single();
	}

	private int statuses(String status) {
		return this.jdbc.sql("SELECT count(*) FROM stock_reservation WHERE status = ?")
			.param(status)
			.query(Integer.class)
			.single();
	}

	private static List<Throwable> atTheSameTime(IntConsumer action) throws InterruptedException {
		CountDownLatch start = new CountDownLatch(1);
		List<Throwable> failures = new ArrayList<>();
		try (ExecutorService threads = Executors.newFixedThreadPool(ORDERS)) {
			List<Future<?>> futures = new ArrayList<>();
			for (int number = 0; number < ORDERS; number++) {
				int own = number;
				futures.add(threads.submit(() -> {
					start.await(10, TimeUnit.SECONDS);
					action.accept(own);
					return null;
				}));
			}
			start.countDown();
			for (Future<?> future : futures) {
				try {
					future.get();
				}
				catch (ExecutionException ex) {
					failures.add(ex.getCause());
				}
			}
		}
		return failures;
	}

}
