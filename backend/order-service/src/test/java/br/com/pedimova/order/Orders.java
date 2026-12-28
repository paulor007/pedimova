package br.com.pedimova.order;

import java.time.Instant;
import java.time.ZoneOffset;
import java.util.UUID;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Orders already in the database, for the tests that start from them. They go straight to
 * the tables, whose rules they follow like any other; how an order is created in real
 * life is the subject of the creation tests.
 */
public final class Orders {

	/** The way from the first status to each one. */
	private static final String[] PATH = { "PENDING", "AWAITING_PAYMENT", "PAID", "PICKING", "SHIPPED", "DELIVERED" };

	private final JdbcClient jdbc;

	private final TransactionTemplate transaction;

	public Orders(JdbcClient jdbc, TransactionTemplate transaction) {
		this.jdbc = jdbc;
		this.transaction = transaction;
	}

	/** An order of one item, in the status asked for; answers its number. */
	public long order(UUID customerId, String customer, int quantity, long unitPriceCents, String status,
			Instant createdAt) {
		return order(customerId, customer, quantity, unitPriceCents, status, createdAt, "PIX", null);
	}

	/** A pending order of 200 cents to be paid with the card of the token. */
	public long byCard(String cardToken) {
		return order(UUID.randomUUID(), "Ana Lima", 2, 100, "PENDING", Instant.now().minusSeconds(60), "CARD",
				cardToken);
	}

	private long order(UUID customerId, String customer, int quantity, long unitPriceCents, String status,
			Instant createdAt, String paymentMethod, String cardToken) {
		return this.transaction.execute((transactionStatus) -> {
			UUID id = UUID.randomUUID();
			this.jdbc.sql("""
					INSERT INTO customer_order (id, customer_id, customer_name, customer_email, payment_method,
					    card_token, item_count, total_cents, idempotency_key, created_by, created_at)
					VALUES (?, ?, ?, 'cliente@example.com', ?, ?, ?, ?, ?, 'someone', ?)
					""")
				.params(id, customerId, customer, paymentMethod, cardToken, quantity, quantity * unitPriceCents,
						UUID.randomUUID(), createdAt.atOffset(ZoneOffset.UTC))
				.update();
			this.jdbc.sql("""
					INSERT INTO order_item (order_id, line, product_id, sku, product_name, quantity, unit_price_cents)
					VALUES (?, 0, ?, 'COZ-001', 'Garrafa térmica 1 L', ?, ?)
					""").params(id, UUID.randomUUID(), quantity, unitPriceCents).update();
			bringTo(id, status);
			return this.jdbc.sql("SELECT number FROM customer_order WHERE id = ?").param(id).query(Long.class).single();
		});
	}

	private void bringTo(UUID id, String status) {
		record(id, PATH[0]);
		if ("CANCELLED".equals(status)) {
			this.jdbc
				.sql("UPDATE customer_order SET status = 'CANCELLED', cancellation_reason = 'INSUFFICIENT_STOCK' "
						+ "WHERE id = ?")
				.param(id)
				.update();
			record(id, status);
			return;
		}
		for (int step = 1; !PATH[step - 1].equals(status); step++) {
			this.jdbc.sql("UPDATE customer_order SET status = ? WHERE id = ?").params(PATH[step], id).update();
			record(id, PATH[step]);
		}
	}

	private void record(UUID id, String status) {
		this.jdbc.sql("INSERT INTO order_history (order_id, status, area) VALUES (?, ?, 'ORDERS')")
			.params(id, status)
			.update();
	}

	/** The history and the items refuse to go, so their triggers rest for this. */
	public void removeAll() {
		this.transaction.executeWithoutResult((status) -> {
			this.jdbc.sql("SET LOCAL session_replication_role = replica").update();
			this.jdbc.sql("DELETE FROM order_history").update();
			this.jdbc.sql("DELETE FROM order_item").update();
			this.jdbc.sql("DELETE FROM customer_order").update();
			this.jdbc.sql("DELETE FROM processed_event").update();
			this.jdbc.sql("DELETE FROM outbox_event").update();
		});
	}

}
