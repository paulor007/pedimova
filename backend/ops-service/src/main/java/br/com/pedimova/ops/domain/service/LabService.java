package br.com.pedimova.ops.domain.service;

import java.time.Clock;
import java.time.Instant;
import java.util.Collection;
import java.util.EnumSet;
import java.util.List;
import java.util.Set;

import br.com.pedimova.ops.domain.exception.LabFullException;
import br.com.pedimova.ops.domain.exception.LabSessionNotOpenException;
import br.com.pedimova.ops.domain.model.Circuit;
import br.com.pedimova.ops.domain.model.Lab;
import br.com.pedimova.ops.domain.model.LabFault;
import br.com.pedimova.ops.domain.model.LabSession;
import br.com.pedimova.ops.domain.model.LabSession.ActiveFault;
import br.com.pedimova.ops.domain.model.PlatformProgram;
import br.com.pedimova.ops.domain.repository.LabSessions;

import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The lab: who has a session, and what each one broke (RN26 to RN31, ADR 0035). Whoever
 * asks is known by the code of the session, which the gateway takes from its key; null
 * means that there is none.
 */
@Service
@EnableConfigurationProperties(LabProperties.class)
public class LabService {

	private final LabSessions labSessions;

	private final ProgramProbe programProbe;

	private final LabProperties properties;

	private final Clock clock;

	LabService(LabSessions labSessions, ProgramProbe programProbe, LabProperties properties, Clock clock) {
		this.labSessions = labSessions;
		this.programProbe = programProbe;
		this.properties = properties;
		this.clock = clock;
	}

	/**
	 * Opens a session.
	 * @param who the name of the person
	 * @throws LabFullException when every place is taken
	 */
	@Transactional
	public Started start(String who) {
		Instant now = this.clock.instant();
		this.labSessions.holdPlaces();
		List<Instant> lastUses = this.labSessions.lastUses(usedAfter(now));
		if (lastUses.size() >= this.properties.places()) {
			throw new LabFullException(lastUses.getFirst().plus(this.properties.idle()));
		}
		String key = LabKeys.newKey();
		String code = LabKeys.codeOf(key);
		this.labSessions.add(code, who, now);
		return new Started(key, find(code, now));
	}

	/**
	 * The lab as it is now. To look at it is not to use it: a page left open ends too.
	 */
	@Transactional(readOnly = true)
	public Lab lab(String code) {
		Instant now = this.clock.instant();
		List<Instant> lastUses = this.labSessions.lastUses(usedAfter(now));
		boolean full = lastUses.size() >= this.properties.places();
		return new Lab((code != null) ? find(code, now) : null, lastUses.size(), this.properties.places(),
				full ? lastUses.getFirst().plus(this.properties.idle()) : null);
	}

	/**
	 * Breaks something, for the orders of this session. Asked again, it lasts from now.
	 */
	@Transactional
	public LabSession turnOn(String code, LabFault fault) {
		Instant now = use(code);
		this.labSessions.turnOn(code, fault, now.plus(this.properties.faultDuration()));
		return find(code, now);
	}

	/** Mends these faults, on or not (RN30). */
	@Transactional
	public LabSession turnOff(String code, Set<LabFault> faults) {
		Instant now = use(code);
		this.labSessions.turnOff(code, faults);
		return find(code, now);
	}

	/** Ends the session, and with it whatever it broke. */
	@Transactional
	public void end(String code) {
		Instant now = use(code);
		this.labSessions.turnOff(code, EnumSet.allOf(LabFault.class));
		this.labSessions.end(code, now);
	}

	/** Something happened to an order of the session: it is being used, if it is open. */
	@Transactional
	public void used(String code) {
		Instant now = this.clock.instant();
		this.labSessions.use(code, usedAfter(now), now);
	}

	/**
	 * What is broken for a session now; nothing, once it is over. The simulated provider
	 * and the notifications ask this about each order of the lab.
	 */
	@Transactional(readOnly = true)
	public Set<LabFault> faultsOf(String code) {
		Instant now = this.clock.instant();
		if (this.labSessions.openAmong(List.of(code), usedAfter(now)).isEmpty()) {
			return Set.of();
		}
		Set<LabFault> faults = EnumSet.noneOf(LabFault.class);
		this.labSessions.faultsOf(code, now).stream().map(ActiveFault::fault).forEach(faults::add);
		return faults;
	}

	/** Which of these sessions are open. */
	@Transactional(readOnly = true)
	public Set<String> openAmong(Collection<String> codes) {
		return this.labSessions.openAmong(codes, usedAfter(this.clock.instant()));
	}

	/**
	 * The circuit of the payment provider for this session (RN28). Until its first call
	 * there is none, which is the same as a closed one.
	 */
	public Circuit circuitOf(String code) {
		if (code == null || openAmong(List.of(code)).isEmpty()) {
			throw new LabSessionNotOpenException();
		}
		return this.programProbe.circuitsOf(PlatformProgram.PAYMENTS)
			.map((circuits) -> circuits.stream()
				.filter((circuit) -> code.equals(circuit.session()))
				.findFirst()
				.orElseGet(() -> circuit(code, Circuit.State.CLOSED)))
			.orElseGet(() -> circuit(code, null));
	}

	private static Circuit circuit(String code, Circuit.State state) {
		return new Circuit(PlatformProgram.PAYMENTS, PlatformProgram.PAYMENT_PROVIDER, code, state, 0, 0);
	}

	private Instant use(String code) {
		Instant now = this.clock.instant();
		if (code == null || !this.labSessions.use(code, usedAfter(now), now)) {
			throw new LabSessionNotOpenException();
		}
		return now;
	}

	private LabSession find(String code, Instant now) {
		return this.labSessions.find(code, usedAfter(now))
			.map((row) -> new LabSession(row.code(), row.startedAt(), row.startedBy(),
					row.lastUsedAt().plus(this.properties.idle()), this.labSessions.faultsOf(code, now)))
			.orElse(null);
	}

	private Instant usedAfter(Instant now) {
		return now.minus(this.properties.idle());
	}

	/**
	 * A session that has just started.
	 *
	 * @param key what its browser proves with that the session is its own; given only
	 * here
	 */
	public record Started(String key, LabSession session) {

		// Whoever prints it does not print the key.
		@Override
		public String toString() {
			return "Started[session=" + this.session + "]";
		}

	}

}
