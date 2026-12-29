package br.com.pedimova.payment;

import java.time.Instant;
import java.time.ZoneOffset;
import java.util.UUID;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Payments already in the database, for the tests that start from them. They go straight
 * to the tables, whose rules they follow like any other; how a payment gets there in real
 * life is the subject of the tests of the calls to the provider.
 */
public final class Payments {

	private final JdbcClient jdbc;

	private final TransactionTemplate transaction;

	public Payments(JdbcClient jdbc, TransactionTemplate transaction) {
		this.jdbc = jdbc;
		this.transaction = transaction;
	}

	/** A PIX of a session of the lab, waiting to be paid; answers its id. */
	public UUID ofTheLab(long orderNumber, String session, Instant createdAt) {
		return payment(orderNumber, "PIX", 200, "AWAITING_PAYMENT", createdAt, session);
	}

	/** A payment in the status asked for, with nothing left to do; answers its id. */
	public UUID payment(long orderNumber, String method, long amountCents, String status, Instant createdAt) {
		return payment(orderNumber, method, amountCents, status, createdAt, null);
	}

	private UUID payment(long orderNumber, String method, long amountCents, String status, Instant createdAt,
			String labSession) {
		UUID id = UUID.randomUUID();
		this.transaction.executeWithoutResult((transactionStatus) -> {
			this.jdbc
				.sql("""
						INSERT INTO payment (id, order_id, order_number, method, amount_cents, status, created_at, updated_at,
						    lab_session)
						VALUES (?, ?, ?, ?, ?, 'AWAITING_PROVIDER', ?, ?, ?)
						""")
				.params(id, UUID.randomUUID(), orderNumber, method, amountCents, createdAt.atOffset(ZoneOffset.UTC),
						createdAt.atOffset(ZoneOffset.UTC), labSession)
				.update();
			boolean pix = "PIX".equals(method);
			if (!"AWAITING_PROVIDER".equals(status)) {
				this.jdbc
					.sql("""
							UPDATE payment SET charge_id = ?, pix_code = ?, expires_at = ?, card_last_digits = ? WHERE id = ?
							""")
					.params("ch_" + orderNumber, pix ? "PIX-SIMULADO-" + orderNumber : null,
							pix ? createdAt.plusSeconds(900).atOffset(ZoneOffset.UTC) : null, pix ? null : "1111", id)
					.update();
				if (pix) {
					move(id, "AWAITING_PAYMENT");
				}
				if ("REFUNDED".equals(status)) {
					move(id, "APPROVED");
				}
				move(id, status);
			}
		});
		return id;
	}

	private void move(UUID id, String status) {
		this.jdbc.sql("""
				UPDATE payment
				SET status = :status,
				    decline_reason = CASE :status WHEN 'DECLINED' THEN 'REFUSED' END,
				    refunded_at = CASE :status WHEN 'REFUNDED' THEN now() END,
				    refund_late = CASE :status WHEN 'REFUNDED' THEN false END
				WHERE id = :id
				""").param("status", status).param("id", id).update();
	}

	/** What is written refuses to go, so its triggers rest for this. */
	public void removeAll() {
		this.transaction.executeWithoutResult((status) -> {
			this.jdbc.sql("SET LOCAL session_replication_role = replica").update();
			for (String table : new String[] { "payment_attempt", "payment_confirmation", "payment", "cancelled_order",
					"processed_event", "outbox_event" }) {
				this.jdbc.sql("DELETE FROM " + table).update();
			}
		});
	}

}
