package br.com.pedimova.inventory.domain.repository;

import java.util.List;
import java.util.UUID;

import br.com.pedimova.inventory.domain.model.OrderToReserve;
import br.com.pedimova.inventory.domain.model.OrderToReserve.Line;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * The stock_reservation table and its items. The row of an order is written once, by the
 * first news of it that arrives: whoever comes second, even at the same instant, waits
 * for it and is told that it is there.
 */
@Repository
public class Reservations {

	private final JdbcClient jdbcClient;

	Reservations(JdbcClient jdbcClient) {
		this.jdbcClient = jdbcClient;
	}

	/**
	 * Writes that the order holds its units.
	 * @return false when the order already had its answer, or was cancelled before
	 */
	public boolean hold(OrderToReserve order) {
		if (!open(order.id(), order.number(), "ACTIVE")) {
			return false;
		}
		for (Line line : order.lines()) {
			this.jdbcClient.sql("INSERT INTO stock_reservation_item (order_id, product_id, quantity) VALUES (?, ?, ?)")
				.params(order.id(), line.productId(), line.quantity())
				.update();
		}
		return true;
	}

	/** Writes that the order holds nothing, because some product is short. */
	public void reject(OrderToReserve order) {
		open(order.id(), order.number(), "REJECTED");
	}

	/**
	 * Marks an order that was cancelled before the stock heard of it (RN25).
	 * @return false when the stock already knows the order
	 */
	public boolean markCancelled(UUID orderId, long orderNumber) {
		return open(orderId, orderNumber, "CANCELLED_FIRST");
	}

	/** The units the order holds now; empty when it holds none, or no longer does. */
	public List<Line> unitsHeldBy(UUID orderId) {
		return this.jdbcClient.sql("""
				SELECT item.product_id, item.quantity
				FROM stock_reservation_item item
				JOIN stock_reservation reservation ON reservation.order_id = item.order_id
				WHERE item.order_id = ? AND reservation.status = 'ACTIVE'
				ORDER BY item.product_id
				""").param(orderId).query(Line.class).list();
	}

	/** Whether the stock has heard of the order. */
	public boolean knows(UUID orderId) {
		return this.jdbcClient.sql("SELECT count(*) FROM stock_reservation WHERE order_id = ?")
			.param(orderId)
			.query(Integer.class)
			.single() == 1;
	}

	/**
	 * Ends the reservation of an order that was cancelled, once.
	 * @return false when it had already ended
	 */
	public boolean release(UUID orderId) {
		return end(orderId, "RELEASED");
	}

	/**
	 * Ends the reservation of an order that left with its units, once.
	 * @return false when it had already ended
	 */
	public boolean deduct(UUID orderId) {
		return end(orderId, "DEDUCTED");
	}

	private boolean end(UUID orderId, String status) {
		return this.jdbcClient.sql("""
				UPDATE stock_reservation SET status = ?, updated_at = now()
				WHERE order_id = ? AND status = 'ACTIVE'
				""").params(status, orderId).update() == 1;
	}

	private boolean open(UUID orderId, long orderNumber, String status) {
		return this.jdbcClient.sql("""
				INSERT INTO stock_reservation (order_id, order_number, status) VALUES (?, ?, ?)
				ON CONFLICT DO NOTHING
				""").params(orderId, orderNumber, status).update() == 1;
	}

}
