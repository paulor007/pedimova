package br.com.pedimova.inventory.domain.repository;

import java.util.UUID;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * The processed_event table.
 */
@Repository
public class ProcessedEvents {

	private final JdbcClient jdbcClient;

	ProcessedEvents(JdbcClient jdbcClient) {
		this.jdbcClient = jdbcClient;
	}

	/**
	 * Writes down that the consumer takes in the event. While another transaction is
	 * taking in the same one, this waits for it to end.
	 * @return false when the event was already taken in, and has nothing left to change
	 */
	public boolean add(String consumer, UUID eventId) {
		return this.jdbcClient.sql("""
				INSERT INTO processed_event (consumer, event_id) VALUES (?, ?)
				ON CONFLICT DO NOTHING
				""").params(consumer, eventId).update() == 1;
	}

}
