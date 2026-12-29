package br.com.pedimova.payment.infrastructure.messaging;

import java.util.List;
import java.util.UUID;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import org.springframework.amqp.AmqpException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Takes the events that wait in outbox_event to RabbitMQ (ADR 0021), as the masterdata
 * service does with its own. An event is marked as published only after RabbitMQ keeps
 * it. If the service stops between the two, the event goes again with the same id, and
 * whoever receives it knows it by that.
 */
@Component
class OutboxPublisher {

	static final int BATCH = 100;

	private static final Logger logger = LoggerFactory.getLogger(OutboxPublisher.class);

	private final JdbcClient jdbcClient;

	private final TransactionTemplate transactionTemplate;

	private final EventBroker eventBroker;

	// So that an outage says so once in the log, and not once per second.
	private boolean interrupted;

	OutboxPublisher(JdbcClient jdbcClient, TransactionTemplate transactionTemplate, EventBroker eventBroker) {
		this.jdbcClient = jdbcClient;
		this.transactionTemplate = transactionTemplate;
		this.eventBroker = eventBroker;
	}

	/**
	 * Publishes what waits, oldest first, until nothing does or RabbitMQ does not keep an
	 * event. What is left waits for the next call.
	 */
	void publishWaiting() {
		try {
			boolean everyEventKept = true;
			int taken = BATCH;
			while (everyEventKept && taken == BATCH) {
				Batch batch = this.transactionTemplate.execute((status) -> publishBatch());
				everyEventKept = batch.kept() == batch.taken();
				taken = batch.taken();
			}
			report(everyEventKept, "RabbitMQ did not confirm every event");
		}
		catch (AmqpException ex) {
			report(false, ex.getClass().getSimpleName());
		}
	}

	// The rows stay locked until the end of the transaction, and another copy of
	// the service skips them.
	private Batch publishBatch() {
		List<OutboxEvent> events = this.jdbcClient.sql("""
				SELECT id, type, occurred_at, payment_state::text AS payment, trace_parent, lab_session
				FROM outbox_event
				WHERE published_at IS NULL
				ORDER BY position
				LIMIT :batch
				FOR UPDATE SKIP LOCKED
				""").param("batch", BATCH).query(OutboxEvent.class).list();
		if (events.isEmpty()) {
			return new Batch(0, 0);
		}
		List<UUID> kept = this.eventBroker.send(events);
		if (!kept.isEmpty()) {
			this.jdbcClient.sql("UPDATE outbox_event SET published_at = now() WHERE id IN (:kept)")
				.param("kept", kept)
				.update();
		}
		return new Batch(events.size(), kept.size());
	}

	private void report(boolean published, String cause) {
		if (!published && !this.interrupted) {
			logger.warn("The events of the payments wait in the outbox: {}", cause);
		}
		if (published && this.interrupted) {
			logger.info("The events of the payments are being published again");
		}
		this.interrupted = !published;
	}

	private record Batch(int taken, int kept) {

	}

}
