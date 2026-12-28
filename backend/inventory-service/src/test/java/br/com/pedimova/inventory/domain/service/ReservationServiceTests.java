package br.com.pedimova.inventory.domain.service;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import br.com.pedimova.inventory.PostgresTestConfiguration;
import br.com.pedimova.inventory.Stock;
import br.com.pedimova.inventory.domain.model.OrderToReserve;
import br.com.pedimova.inventory.domain.model.OrderToReserve.Line;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.support.TransactionTemplate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.tuple;

/*
 * What the stock does with the news of the orders (RN06 to RN08, RN14, RN24, RN25). The
 * sums are checked in the commit, so nothing here runs in a transaction of the test.
 */
@SpringBootTest
@Import(PostgresTestConfiguration.class)
class ReservationServiceTests {

	private static final long NUMBER = 1042;

	@Autowired
	private ReservationService reservations;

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
		this.thermos = this.stock.product("COZ-001", "Garrafa térmica 1 L", 5, 10, 0);
		this.blender = this.stock.product("ELE-002", "Liquidificador 900 W", 0, 3, 0);
	}

	@AfterEach
	void clean() {
		this.stock.removeAll(this.transaction);
	}

	@Test
	void holdsEveryUnitOfAnOrder() {
		UUID order = created(new Line(this.thermos, 4), new Line(this.blender, 3));

		assertThat(balance(this.thermos)).containsExactly(10, 4, 6);
		assertThat(balance(this.blender)).containsExactly(3, 3, 0);
		assertThat(movements())
			.extracting("kind", "product_id", "quantity", "available_after", "order_id", "order_number")
			.containsExactly(tuple("RESERVATION", this.thermos, 4, 6, order, NUMBER),
					tuple("RESERVATION", this.blender, 3, 0, order, NUMBER));
		assertThat(answers()).containsExactly("stock.reserved " + order + " " + NUMBER);
	}

	// RN07: one product short, and the other keeps all its units.
	@Test
	void holdsNothingWhenOneProductIsShort() {
		UUID order = created(new Line(this.thermos, 1), new Line(this.blender, 4));

		assertThat(balance(this.thermos)).containsExactly(10, 0, 10);
		assertThat(balance(this.blender)).containsExactly(3, 0, 3);
		assertThat(movements()).isEmpty();
		assertThat(statusOf(order)).isEqualTo("REJECTED");
		assertThat(answers()).containsExactly("stock.rejected " + order + " " + NUMBER);
	}

	// What is promised to one order is not there for the next (RN06).
	@Test
	void countsWhatOtherOrdersHold() {
		created(new Line(this.blender, 2));

		UUID second = created(new Line(this.blender, 2));

		assertThat(statusOf(second)).isEqualTo("REJECTED");
		assertThat(balance(this.blender)).containsExactly(3, 2, 1);
	}

	// Its news has not arrived yet, or it was deleted: either way there are no units.
	@Test
	void hasNoUnitsOfAProductItDoesNotKnow() {
		UUID order = created(new Line(this.thermos, 1), new Line(UUID.randomUUID(), 1));

		assertThat(statusOf(order)).isEqualTo("REJECTED");
		assertThat(balance(this.thermos)).containsExactly(10, 0, 10);
	}

	@Test
	void givesBackWhatACancelledOrderHeld() {
		UUID order = created(new Line(this.thermos, 4), new Line(this.blender, 1));

		this.reservations.cancel(UUID.randomUUID(), order, NUMBER);

		assertThat(balance(this.thermos)).containsExactly(10, 0, 10);
		assertThat(balance(this.blender)).containsExactly(3, 0, 3);
		assertThat(statusOf(order)).isEqualTo("RELEASED");
		assertThat(movements()).filteredOn("kind", "RELEASE")
			.extracting("quantity", "available_after")
			.containsExactlyInAnyOrder(tuple(4, 10), tuple(1, 3));
		// Nobody waits for an answer to a cancellation.
		assertThat(answers()).hasSize(1);
	}

	// RN25: the cancellation overtook the order.
	@Test
	void holdsNothingForAnOrderCancelledBefore() {
		UUID order = UUID.randomUUID();
		this.reservations.cancel(UUID.randomUUID(), order, NUMBER);

		this.reservations.reserve(UUID.randomUUID(),
				new OrderToReserve(order, NUMBER, List.of(new Line(this.thermos, 1))));

		assertThat(statusOf(order)).isEqualTo("CANCELLED_FIRST");
		assertThat(balance(this.thermos)).containsExactly(10, 0, 10);
		assertThat(movements()).isEmpty();
		assertThat(answers()).isEmpty();
	}

	// A rejected order is cancelled for that, and the news of it comes back here.
	@Test
	void hasNothingToGiveBackForARejectedOrder() {
		UUID order = created(new Line(this.blender, 4));

		this.reservations.cancel(UUID.randomUUID(), order, NUMBER);

		assertThat(statusOf(order)).isEqualTo("REJECTED");
		assertThat(balance(this.blender)).containsExactly(3, 0, 3);
	}

	// RN08: the units leave, and what is available was already without them.
	@Test
	void letsGoTheUnitsOfAnOrderThatWasShipped() {
		UUID order = created(new Line(this.thermos, 4), new Line(this.blender, 1));

		this.reservations.deduct(UUID.randomUUID(), order, NUMBER);

		assertThat(balance(this.thermos)).containsExactly(6, 0, 6);
		assertThat(balance(this.blender)).containsExactly(2, 0, 2);
		assertThat(statusOf(order)).isEqualTo("DEDUCTED");
		assertThat(movements()).filteredOn("kind", "DEDUCTION")
			.extracting("quantity", "available_after", "order_id", "order_number")
			.containsExactlyInAnyOrder(tuple(4, 6, order, NUMBER), tuple(1, 2, order, NUMBER));
		// Nobody waits for an answer.
		assertThat(answers()).hasSize(1);
	}

	// What is promised to the others stays where it is.
	@Test
	void letsGoOnlyWhatTheOrderHeld() {
		UUID shipped = created(new Line(this.thermos, 4));
		created(new Line(this.thermos, 3));

		this.reservations.deduct(UUID.randomUUID(), shipped, NUMBER);

		assertThat(balance(this.thermos)).containsExactly(6, 3, 3);
	}

	// RN14 and RN25: the units leave once, and nothing that comes later brings them back.
	@Test
	void letsTheUnitsGoOnce() {
		UUID shipping = UUID.randomUUID();
		UUID order = created(new Line(this.thermos, 4));

		for (UUID event : List.of(shipping, shipping, UUID.randomUUID())) {
			this.reservations.deduct(event, order, NUMBER);
		}
		this.reservations.cancel(UUID.randomUUID(), order, NUMBER);

		assertThat(balance(this.thermos)).containsExactly(6, 0, 6);
		assertThat(statusOf(order)).isEqualTo("DEDUCTED");
		assertThat(movements()).hasSize(2);
	}

	// RN24: the order service never says it, and if it did the units would stay.
	@Test
	void letsNothingGoForAnOrderThatWasCancelled() {
		UUID order = created(new Line(this.thermos, 4));
		this.reservations.cancel(UUID.randomUUID(), order, NUMBER);

		this.reservations.deduct(UUID.randomUUID(), order, NUMBER);

		assertThat(balance(this.thermos)).containsExactly(10, 0, 10);
		assertThat(statusOf(order)).isEqualTo("RELEASED");
	}

	@Test
	void refusesTheShippingOfAnOrderItDoesNotKnow() {
		UUID event = UUID.randomUUID();

		assertThatThrownBy(() -> this.reservations.deduct(event, UUID.randomUUID(), NUMBER))
			.isInstanceOf(IllegalStateException.class);

		// It is not taken as done: whoever looks into it may send it again.
		assertThat(this.jdbc.sql("SELECT count(*) FROM processed_event WHERE event_id = ?")
			.param(event)
			.query(Integer.class)
			.single()).isZero();
	}

	// RN14: the same event again, and the same news in another event.
	@Test
	void takesEachNewsOnce() {
		UUID creation = UUID.randomUUID();
		UUID cancellation = UUID.randomUUID();
		OrderToReserve order = new OrderToReserve(UUID.randomUUID(), NUMBER, List.of(new Line(this.thermos, 4)));

		for (UUID event : List.of(creation, creation, UUID.randomUUID())) {
			this.reservations.reserve(event, order);
		}
		assertThat(balance(this.thermos)).containsExactly(10, 4, 6);

		for (UUID event : List.of(cancellation, cancellation, UUID.randomUUID())) {
			this.reservations.cancel(event, order.id(), NUMBER);
		}
		this.reservations.reserve(UUID.randomUUID(), order);
		assertThat(balance(this.thermos)).containsExactly(10, 0, 10);
		assertThat(movements()).hasSize(2);
		assertThat(answers()).hasSize(1);
	}

	private UUID created(Line... lines) {
		UUID order = UUID.randomUUID();
		this.reservations.reserve(UUID.randomUUID(), new OrderToReserve(order, NUMBER, List.of(lines)));
		return order;
	}

	/** Physical, reserved and available. */
	private List<Integer> balance(UUID product) {
		Map<String, Object> row = this.jdbc.sql("SELECT * FROM stock_item WHERE product_id = ?")
			.param(product)
			.query()
			.singleRow();
		return List.of((Integer) row.get("physical"), (Integer) row.get("reserved"), (Integer) row.get("available"));
	}

	private String statusOf(UUID order) {
		return this.jdbc.sql("SELECT status FROM stock_reservation WHERE order_id = ?")
			.param(order)
			.query(String.class)
			.single();
	}

	private List<Map<String, Object>> movements() {
		return this.jdbc.sql("SELECT * FROM stock_movement ORDER BY position").query().listOfRows();
	}

	private List<String> answers() {
		return this.jdbc.sql("""
				SELECT type || ' ' || (reservation ->> 'orderId') || ' ' || (reservation ->> 'orderNumber')
				FROM outbox_event ORDER BY position
				""").query(String.class).list();
	}

}
