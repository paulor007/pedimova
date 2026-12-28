package br.com.pedimova.notification.domain.repository;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

import br.com.pedimova.notification.domain.model.Notification;
import br.com.pedimova.notification.domain.model.NotificationStatus;
import br.com.pedimova.notification.domain.model.OrderNews;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * The notification table.
 */
@Repository
public class Notifications {

	private final JdbcClient jdbcClient;

	Notifications(JdbcClient jdbcClient) {
		this.jdbcClient = jdbcClient;
	}

	/** The e-mail of these news, if there was an attempt at it. */
	public Optional<Notification> findOf(OrderNews news) {
		return this.jdbcClient.sql("SELECT * FROM notification WHERE order_id = ? AND kind = ?")
			.params(news.orderId(), news.kind().name())
			.query(Notification.class)
			.optional();
	}

	/** The e-mails of an order, in the order they were first attempted. */
	public List<Notification> findByOrderNumber(long orderNumber) {
		return this.jdbcClient.sql("SELECT * FROM notification WHERE order_number = ? ORDER BY created_at, id")
			.param(orderNumber)
			.query(Notification.class)
			.list();
	}

	/**
	 * Writes down how an attempt ended.
	 * @param attempts how many there were, with this one
	 * @param nextTryAt when the next one is due, or null when there is none
	 */
	public void record(OrderNews news, NotificationStatus status, int attempts, Instant nextTryAt) {
		this.jdbcClient.sql("""
				INSERT INTO notification (id, order_id, order_number, kind, status, attempts, next_try_at)
				VALUES (:id, :order, :number, :kind, :status, :attempts, :nextTryAt::timestamptz)
				ON CONFLICT ON CONSTRAINT notification_once DO UPDATE
				SET status = EXCLUDED.status, attempts = EXCLUDED.attempts, next_try_at = EXCLUDED.next_try_at,
					updated_at = now()
				""")
			.param("id", news.eventId())
			.param("order", news.orderId())
			.param("number", news.orderNumber())
			.param("kind", news.kind().name())
			.param("status", status.name())
			.param("attempts", attempts)
			.param("nextTryAt", (nextTryAt != null) ? nextTryAt.toString() : null)
			.update();
	}

}
