package br.com.pedimova.ops.domain.repository;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.Set;

import br.com.pedimova.ops.domain.model.LabFault;
import br.com.pedimova.ops.domain.model.LabSession.ActiveFault;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * The sessions of the lab and their faults. A session is open while nobody ended it and
 * it was used after the moment every method asks for.
 */
@Repository
public class LabSessions {

	private static final String OPEN = " ended_at IS NULL AND last_used_at > :usedAfter ";

	// Any number does, as long as nothing else locks by it.
	private static final long PLACES = 0x6c6162L;

	private final JdbcClient jdbcClient;

	LabSessions(JdbcClient jdbcClient) {
		this.jdbcClient = jdbcClient;
	}

	/** One at a time, until the end of the transaction: whoever counts the places. */
	public void holdPlaces() {
		this.jdbcClient.sql("SELECT pg_advisory_xact_lock(:places)").param("places", PLACES).query().listOfRows();
	}

	/** When each open session was last used, the one that will be over first, first. */
	public List<Instant> lastUses(Instant usedAfter) {
		return this.jdbcClient.sql("SELECT last_used_at FROM lab_session WHERE" + OPEN + "ORDER BY last_used_at")
			.param("usedAfter", at(usedAfter))
			.query((row, number) -> instant(row, "last_used_at"))
			.list();
	}

	public void add(String code, String startedBy, Instant now) {
		this.jdbcClient.sql("""
				INSERT INTO lab_session (code, started_at, started_by, last_used_at)
				VALUES (:code, :now, :by, :now)
				""").param("code", code).param("by", startedBy).param("now", at(now)).update();
	}

	public Optional<Row> find(String code, Instant usedAfter) {
		return this.jdbcClient.sql("SELECT * FROM lab_session WHERE code = :code AND" + OPEN)
			.param("code", code)
			.param("usedAfter", at(usedAfter))
			.query((row, number) -> new Row(row.getString("code"), instant(row, "started_at"),
					row.getString("started_by"), instant(row, "last_used_at")))
			.optional();
	}

	/** Which of these are open. */
	public Set<String> openAmong(Collection<String> codes, Instant usedAfter) {
		if (codes.isEmpty()) {
			return Set.of();
		}
		return this.jdbcClient.sql("SELECT code FROM lab_session WHERE code IN (:codes) AND" + OPEN)
			.param("codes", codes)
			.param("usedAfter", at(usedAfter))
			.query(String.class)
			.set();
	}

	/**
	 * Someone used it, and it lasts longer. The row stays locked until the end of the
	 * transaction.
	 * @return whether it is open
	 */
	public boolean use(String code, Instant usedAfter, Instant now) {
		return this.jdbcClient
			.sql("UPDATE lab_session SET last_used_at = greatest(last_used_at, :now) WHERE code = :code AND" + OPEN)
			.param("code", code)
			.param("usedAfter", at(usedAfter))
			.param("now", at(now))
			.update() > 0;
	}

	public void end(String code, Instant now) {
		this.jdbcClient.sql("UPDATE lab_session SET ended_at = :now WHERE code = :code AND ended_at IS NULL")
			.param("code", code)
			.param("now", at(now))
			.update();
	}

	/** Turned on again, it lasts from now. */
	public void turnOn(String code, LabFault fault, Instant until) {
		this.jdbcClient.sql("""
				INSERT INTO lab_fault (session, fault, until) VALUES (:code, :fault, :until)
				ON CONFLICT ON CONSTRAINT lab_fault_pk DO UPDATE SET until = EXCLUDED.until
				""").param("code", code).param("fault", fault.name()).param("until", at(until)).update();
	}

	public void turnOff(String code, Collection<LabFault> faults) {
		this.jdbcClient.sql("DELETE FROM lab_fault WHERE session = :code AND fault IN (:faults)")
			.param("code", code)
			.param("faults", faults.stream().map(LabFault::name).toList())
			.update();
	}

	/** The faults that are on, whether or not the session is open. */
	public List<ActiveFault> faultsOf(String code, Instant now) {
		return this.jdbcClient.sql("SELECT * FROM lab_fault WHERE session = :code AND until > :now ORDER BY fault")
			.param("code", code)
			.param("now", at(now))
			.query((row, number) -> new ActiveFault(LabFault.valueOf(row.getString("fault")), instant(row, "until")))
			.list();
	}

	private static OffsetDateTime at(Instant moment) {
		return moment.atOffset(ZoneOffset.UTC);
	}

	private static Instant instant(ResultSet row, String column) throws SQLException {
		return row.getObject(column, OffsetDateTime.class).toInstant();
	}

	/** A session as the table has it. */
	public record Row(String code, Instant startedAt, String startedBy, Instant lastUsedAt) {

	}

}
