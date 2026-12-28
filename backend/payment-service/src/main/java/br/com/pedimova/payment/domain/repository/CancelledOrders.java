package br.com.pedimova.payment.domain.repository;

import java.util.UUID;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * The cancelled_order table: the orders cancelled before their payment was asked for
 * (RN25).
 */
@Repository
public class CancelledOrders {

	private final JdbcClient jdbcClient;

	CancelledOrders(JdbcClient jdbcClient) {
		this.jdbcClient = jdbcClient;
	}

	/**
	 * Keeps the news of the order to this transaction, until it ends. Its request and its
	 * cancellation, taken in at the same instant, would not see each other.
	 */
	public void hold(UUID orderId) {
		this.jdbcClient.sql("SELECT pg_advisory_xact_lock(hashtextextended(?, 0))")
			.param(orderId.toString())
			.query()
			.listOfRows();
	}

	public void add(UUID orderId) {
		this.jdbcClient.sql("INSERT INTO cancelled_order (order_id) VALUES (?) ON CONFLICT DO NOTHING")
			.param(orderId)
			.update();
	}

	public boolean contains(UUID orderId) {
		return this.jdbcClient.sql("SELECT EXISTS (SELECT FROM cancelled_order WHERE order_id = ?)")
			.param(orderId)
			.query(Boolean.class)
			.single();
	}

}
