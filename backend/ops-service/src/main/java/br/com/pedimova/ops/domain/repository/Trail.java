package br.com.pedimova.ops.domain.repository;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import br.com.pedimova.ops.domain.model.Delivery;
import br.com.pedimova.ops.domain.model.DeliveryStatus;
import br.com.pedimova.ops.domain.model.EventQueue;
import br.com.pedimova.ops.domain.model.EventType;
import br.com.pedimova.ops.domain.model.Receipt;
import br.com.pedimova.ops.domain.model.RecordedEvent;
import br.com.pedimova.ops.domain.model.TrailFilter;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.core.simple.JdbcClient.StatementSpec;
import org.springframework.stereotype.Repository;

/**
 * The event and the delivery tables.
 */
@Repository
public class Trail {

	private static final String FILTER = """
			WHERE (:order::bigint IS NULL OR event.order_number = :order::bigint)
				AND (:type::text IS NULL OR event.type = :type::text)
				AND (:status::text IS NULL OR EXISTS (
					SELECT 1 FROM delivery WHERE delivery.event_id = event.id AND delivery.status = :status::text))
			""";

	private final JdbcClient jdbcClient;

	Trail(JdbcClient jdbcClient) {
		this.jdbcClient = jdbcClient;
	}

	/** Writes the event down, unless it already is. */
	public void add(RecordedEvent event) {
		this.jdbcClient.sql("""
				INSERT INTO event (id, type, order_number, occurred_at, trace_id, content)
				VALUES (:id, :type, :order, :occurredAt::timestamptz, :trace, :content::json)
				ON CONFLICT ON CONSTRAINT event_pk DO NOTHING
				""")
			.param("id", event.id())
			.param("type", event.type().name())
			.param("order", event.orderNumber())
			.param("occurredAt", event.occurredAt().toString())
			.param("trace", event.traceId())
			.param("content", event.content())
			.update();
	}

	/** Expects an answer of the service, unless it already said something. */
	public void expect(UUID eventId, EventQueue queue, Instant since) {
		this.jdbcClient.sql("""
				INSERT INTO delivery (event_id, queue, status, updated_at)
				VALUES (:event, :queue, 'WAITING', :since::timestamptz)
				ON CONFLICT ON CONSTRAINT delivery_pk DO NOTHING
				""")
			.param("event", eventId)
			.param("queue", queue.queueName())
			.param("since", since.toString())
			.update();
	}

	/**
	 * Writes down what the service said, in place of what it said before. What it said
	 * before the message was discarded, and only arrives now, changes nothing.
	 */
	public void settle(Receipt receipt) {
		this.jdbcClient.sql("""
				INSERT INTO delivery (event_id, queue, status, attempts, next_try_at, reason, updated_at)
				VALUES (:event, :queue, :status, :attempts, :nextTryAt::timestamptz, :reason, :at::timestamptz)
				ON CONFLICT ON CONSTRAINT delivery_pk DO UPDATE
				SET status = EXCLUDED.status, attempts = EXCLUDED.attempts, next_try_at = EXCLUDED.next_try_at,
					reason = EXCLUDED.reason, updated_at = EXCLUDED.updated_at
				WHERE delivery.status <> 'DISCARDED' OR EXCLUDED.updated_at > delivery.updated_at
				""")
			.param("event", receipt.eventId())
			.param("queue", receipt.queue().queueName())
			.param("status", receipt.status().name())
			.param("attempts", receipt.attempts())
			.param("nextTryAt", (receipt.nextTryAt() != null) ? receipt.nextTryAt().toString() : null)
			.param("reason", receipt.reason())
			.param("at", receipt.at().toString())
			.update();
	}

	/**
	 * Writes down what a person decided about a message of the dead letter queue. The row
	 * stays locked until the end of the transaction: what the service says next is
	 * written after this.
	 */
	public void decide(UUID eventId, EventQueue queue, DeliveryStatus status, String decidedBy, Instant at) {
		this.jdbcClient.sql("""
				INSERT INTO delivery (event_id, queue, status, updated_at, decided_by, decided_at)
				VALUES (:event, :queue, :status, :at::timestamptz, :by, :at::timestamptz)
				ON CONFLICT ON CONSTRAINT delivery_pk DO UPDATE
				SET status = EXCLUDED.status, next_try_at = NULL, updated_at = EXCLUDED.updated_at,
					decided_by = EXCLUDED.decided_by, decided_at = EXCLUDED.decided_at
				""")
			.param("event", eventId)
			.param("queue", queue.queueName())
			.param("status", status.name())
			.param("by", decidedBy)
			.param("at", at.toString())
			.update();
	}

	public long count(TrailFilter filter) {
		return filtered("SELECT count(*) FROM event " + FILTER, filter).query(Long.class).single();
	}

	/** The events of a page, the last to happen first. */
	public List<RecordedEvent> find(TrailFilter filter, int limit, long offset) {
		return filtered("SELECT * FROM event " + FILTER + "ORDER BY occurred_at DESC, id LIMIT :limit OFFSET :offset",
				filter)
			.param("limit", limit)
			.param("offset", offset)
			.query(Trail::event)
			.list();
	}

	public Optional<RecordedEvent> findById(UUID id) {
		return this.jdbcClient.sql("SELECT * FROM event WHERE id = ?").param(id).query(Trail::event).optional();
	}

	/** Which of these events the trail has. */
	public Set<UUID> recordedAmong(Collection<UUID> eventIds) {
		if (eventIds.isEmpty()) {
			return Set.of();
		}
		return this.jdbcClient.sql("SELECT id FROM event WHERE id IN (:events)")
			.param("events", eventIds)
			.query(UUID.class)
			.set();
	}

	/** How these events stand in each service. */
	public List<Delivery> deliveriesOf(Collection<UUID> eventIds) {
		if (eventIds.isEmpty()) {
			return List.of();
		}
		return this.jdbcClient.sql("SELECT * FROM delivery WHERE event_id IN (:events)")
			.param("events", eventIds)
			.query(Trail::delivery)
			.list();
	}

	private StatementSpec filtered(String sql, TrailFilter filter) {
		return this.jdbcClient.sql(sql)
			.param("order", filter.orderNumber())
			.param("type", (filter.type() != null) ? filter.type().name() : null)
			.param("status", (filter.status() != null) ? filter.status().name() : null);
	}

	private static RecordedEvent event(ResultSet row, int number) throws SQLException {
		return new RecordedEvent(row.getObject("id", UUID.class), EventType.valueOf(row.getString("type")),
				row.getObject("order_number", Long.class), instant(row, "occurred_at"), row.getString("trace_id"),
				row.getString("content"));
	}

	private static Delivery delivery(ResultSet row, int number) throws SQLException {
		return new Delivery(row.getObject("event_id", UUID.class),
				EventQueue.named(row.getString("queue")).orElseThrow(), DeliveryStatus.valueOf(row.getString("status")),
				row.getObject("attempts", Integer.class), instant(row, "next_try_at"), row.getString("reason"),
				instant(row, "updated_at"), row.getString("decided_by"), instant(row, "decided_at"));
	}

	private static Instant instant(ResultSet row, String column) throws SQLException {
		OffsetDateTime moment = row.getObject(column, OffsetDateTime.class);
		return (moment != null) ? moment.toInstant() : null;
	}

}
