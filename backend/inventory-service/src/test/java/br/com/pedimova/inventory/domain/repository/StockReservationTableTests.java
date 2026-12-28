package br.com.pedimova.inventory.domain.repository;

import java.util.List;
import java.util.UUID;

import br.com.pedimova.inventory.PostgresTestConfiguration;
import br.com.pedimova.inventory.Stock;
import org.assertj.core.api.ThrowableAssert.ThrowingCallable;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.postgresql.util.PSQLException;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.support.TransactionTemplate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatNoException;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/*
 * What the tables of the reservations refuse by themselves, checked with plain SQL: these
 * rules hold whoever writes. Some are checked in the commit, so nothing here runs in a
 * transaction of the test.
 */
@SpringBootTest
@Import(PostgresTestConfiguration.class)
class StockReservationTableTests {

	@Autowired
	private JdbcClient jdbc;

	@Autowired
	private TransactionTemplate transaction;

	private Stock stock;

	private UUID product;

	private UUID order;

	@BeforeEach
	void aProductAndAnOrderThatHoldsTwo() {
		this.stock = new Stock(this.jdbc);
		this.product = this.stock.product("COZ-001", "Garrafa térmica 1 L", 0, 5, 0);
		this.order = UUID.randomUUID();
		reserve(this.order, 2, 2);
	}

	@AfterEach
	void clean() {
		this.stock.removeAll(this.transaction);
	}

	// Units promised without an order, or an order whose units nobody set aside.
	@Test
	void keepsTheReservedUnitsAndTheReservationsEqual() {
		assertRefused(() -> this.jdbc.sql("UPDATE stock_item SET reserved = 1").update(),
				"stock_item_reserved_adds_up");
		assertRefused(() -> reserve(UUID.randomUUID(), 1, 0), "stock_item_reserved_adds_up");
		assertRefused(() -> reserve(UUID.randomUUID(), 1, 2), "stock_item_reserved_adds_up");
		assertRefused(() -> this.jdbc.sql("UPDATE stock_reservation SET status = 'RELEASED'").update(),
				"stock_item_reserved_adds_up");
		assertThatNoException().isThrownBy(() -> reserve(UUID.randomUUID(), 1, 1));
	}

	// RN06 also for whoever writes straight to the table.
	@Test
	void neverPromisesMoreThanThereIs() {
		assertRefused(() -> reserve(UUID.randomUUID(), 4, 4), "stock_item_available_not_negative");
	}

	@Test
	void asksForItemsOfWhatIsHeldAndOfNothingElse() {
		assertRefused(() -> insert(UUID.randomUUID(), "ACTIVE"), "stock_reservation_whole");
		assertRefused(() -> this.transaction.executeWithoutResult((status) -> {
			UUID rejected = UUID.randomUUID();
			insert(rejected, "REJECTED");
			item(rejected, 1);
		}), "stock_reservation_whole");
		assertRefused(() -> insert(this.order, "ACTIVE"), "stock_reservation_pk");
	}

	@ParameterizedTest
	@ValueSource(strings = { "UPDATE stock_reservation SET status = 'REJECTED'",
			"UPDATE stock_reservation SET order_number = 1", "DELETE FROM stock_reservation",
			"TRUNCATE stock_reservation CASCADE" })
	void neverRewritesAReservation(String statement) {
		assertRefused(() -> this.jdbc.sql(statement).update(), "stock_reservation_protected");
	}

	// RN25: given back once.
	@Test
	void neverHoldsAgainWhatWasGivenBack() {
		this.transaction.executeWithoutResult((status) -> {
			this.jdbc.sql("UPDATE stock_reservation SET status = 'RELEASED'").update();
			this.jdbc.sql("UPDATE stock_item SET reserved = 0").update();
		});

		assertRefused(() -> this.jdbc.sql("UPDATE stock_reservation SET status = 'ACTIVE'").update(),
				"stock_reservation_protected");
		assertRefused(() -> this.jdbc.sql("UPDATE stock_reservation SET status = 'RELEASED'").update(),
				"stock_reservation_protected");
	}

	// RN25: what left with the order does not come back, nor leaves again.
	@Test
	void neverMovesAgainWhatWasShipped() {
		this.transaction.executeWithoutResult((status) -> {
			this.jdbc.sql("UPDATE stock_reservation SET status = 'DEDUCTED'").update();
			this.jdbc.sql("UPDATE stock_item SET reserved = 0, physical = physical - 2").update();
		});

		for (String status : List.of("ACTIVE", "RELEASED", "DEDUCTED")) {
			assertRefused(() -> this.jdbc.sql("UPDATE stock_reservation SET status = ?").param(status).update(),
					"stock_reservation_protected");
		}
	}

	// The reservation ends together with the promise.
	@Test
	void shipsNothingThatIsStillPromised() {
		assertRefused(() -> this.jdbc.sql("UPDATE stock_reservation SET status = 'DEDUCTED'").update(),
				"stock_item_reserved_adds_up");
		assertRefused(() -> insert(UUID.randomUUID(), "DEDUCTED"), "stock_reservation_whole");
	}

	@ParameterizedTest
	@ValueSource(strings = { "UPDATE stock_reservation_item SET quantity = 1", "DELETE FROM stock_reservation_item",
			"TRUNCATE stock_reservation_item CASCADE" })
	void neverRewritesItsItems(String statement) {
		assertThatThrownBy(() -> this.jdbc.sql(statement).update()).rootCause().hasMessageContaining("is not allowed");
	}

	// RN14 and RF11: each way once, always of a reservation, and nothing of a person.
	@ParameterizedTest
	@CsvSource(textBlock = """
			'RESERVATION', 'order', NULL,     stock_movement_once_per_order
			'RELEASE',     'other', NULL,     stock_movement_reservation_fk
			'RELEASE',     'order', 'Quebra', stock_movement_origin_valid
			'RELEASE',     '',      NULL,     stock_movement_origin_valid
			'ADJUSTMENT',  'order', 'Quebra', stock_movement_origin_valid
			'DEDUCTION',   'order', 'Quebra', stock_movement_origin_valid
			'SHIPMENT',    'order', NULL,     stock_movement_kind_valid
			""", nullValues = "NULL", quoteCharacter = '\'')
	void tellsAMovementOfAnOrderFromAnAdjustment(String kind, String whose, String reason, String constraint) {
		movement("RESERVATION", this.order, null);
		UUID whoseOrder = switch (whose) {
			case "order" -> this.order;
			case "other" -> UUID.randomUUID();
			default -> null;
		};

		assertRefused(() -> movement(kind, whoseOrder, reason), constraint);
	}

	@Test
	void takesTheTwoMovementsOfAnOrder() {
		assertThatNoException().isThrownBy(() -> {
			movement("RESERVATION", this.order, null);
			movement("RELEASE", this.order, null);
		});
	}

	private void reserve(UUID order, int held, int reserved) {
		this.transaction.executeWithoutResult((status) -> {
			insert(order, "ACTIVE");
			item(order, held);
			this.jdbc.sql("UPDATE stock_item SET reserved = reserved + ?").param(reserved).update();
		});
	}

	private void insert(UUID order, String status) {
		this.jdbc.sql("INSERT INTO stock_reservation (order_id, order_number, status) VALUES (?, 1042, ?)")
			.params(order, status)
			.update();
	}

	private void item(UUID order, int quantity) {
		this.jdbc.sql("INSERT INTO stock_reservation_item (order_id, product_id, quantity) VALUES (?, ?, ?)")
			.params(order, this.product, quantity)
			.update();
	}

	private void movement(String kind, UUID order, String reason) {
		this.jdbc
			.sql("""
					INSERT INTO stock_movement (id, product_id, kind, quantity, available_after, order_id, order_number, reason)
					VALUES (uuidv7(), :product, :kind, 2, 3, :order::uuid, CASE WHEN :order::uuid IS NULL THEN NULL ELSE 1042 END, :reason)
					""")
			.param("product", this.product)
			.param("kind", kind)
			.param("order", (order != null) ? order.toString() : null)
			.param("reason", reason)
			.update();
	}

	private static void assertRefused(ThrowingCallable write, String constraint) {
		assertThatThrownBy(write).rootCause()
			.isInstanceOfSatisfying(PSQLException.class,
					(refusal) -> assertThat(refusal.getServerErrorMessage().getConstraint()).isEqualTo(constraint));
	}

}
