package br.com.pedimova.payment.infrastructure.provider;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.stream.Stream;

import org.springframework.stereotype.Component;

/**
 * The circuits of the provider: the one of the shop, and one for each session of the lab
 * (RN28, ADR 0035). With a circuit in common, five failures made on purpose by one
 * visitor would stop the payments of everybody.
 */
@Component
class ProviderCircuits {

	/**
	 * Without a call for this long, the circuit of a session is thrown away: the session
	 * ended, or its next call may as well start from a closed one.
	 */
	static final Duration KEPT = Duration.ofMinutes(10);

	private final ProviderCircuit shop = new ProviderCircuit(null);

	private final Map<String, Used> ofTheLab = new ConcurrentHashMap<>();

	private final Clock clock;

	ProviderCircuits(Clock clock) {
		this.clock = clock;
	}

	/**
	 * The circuit for a call.
	 * @param labSession null for the payments of the shop
	 */
	ProviderCircuit of(String labSession) {
		if (labSession == null) {
			return this.shop;
		}
		Instant now = this.clock.instant();
		return this.ofTheLab
			.compute(labSession,
					(session, used) -> new Used((used != null) ? used.circuit() : new ProviderCircuit(session), now))
			.circuit();
	}

	/** How each one is now, the one of the shop first. */
	List<ProviderCircuit.Reading> readings() {
		Instant oldest = this.clock.instant().minus(KEPT);
		this.ofTheLab.values().removeIf((used) -> !used.at().isAfter(oldest));
		return Stream.concat(Stream.of(this.shop.reading()),
				this.ofTheLab.values()
					.stream()
					.map((used) -> used.circuit().reading())
					.sorted(Comparator.comparing(ProviderCircuit.Reading::session)))
			.toList();
	}

	private record Used(ProviderCircuit circuit, Instant at) {
	}

}
