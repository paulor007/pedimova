package br.com.pedimova.payment.infrastructure.provider;

import java.time.Duration;

import br.com.pedimova.payment.ClockTestConfiguration.MovableClock;
import br.com.pedimova.payment.domain.exception.ProviderNotAnsweringException;
import br.com.pedimova.payment.domain.model.ProviderAttempt;
import br.com.pedimova.payment.infrastructure.provider.ProviderCircuit.Reading;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowable;

/*
 * One circuit for the shop and one for each session of the lab (RN28).
 */
class ProviderCircuitsTests {

	private static final String SESSION = "lab-aaaaaaaaaaaaaaaa";

	private static final String ANOTHER = "lab-bbbbbbbbbbbbbbbb";

	private final MovableClock clock = new MovableClock();

	private final ProviderCircuits circuits = new ProviderCircuits(this.clock);

	@Test
	void hasOnlyTheOneOfTheShopAtFirst() {
		assertThat(this.circuits.readings()).containsExactly(new Reading("payment-provider", null, "CLOSED", 0, 0));
	}

	@Test
	void opensOnlyTheOneOfTheSessionThatFails() {
		this.circuits.of(ANOTHER).make(() -> "answered");
		fail(SESSION);

		assertThat(this.circuits.readings()).containsExactly(new Reading("payment-provider", null, "CLOSED", 0, 0),
				new Reading("payment-provider", SESSION, "OPEN", 5, 5),
				new Reading("payment-provider", ANOTHER, "CLOSED", 1, 0));
		assertThat(this.circuits.of(null).make(() -> "still goes")).isEqualTo("still goes");
		assertThat(this.circuits.of(ANOTHER).make(() -> "still goes")).isEqualTo("still goes");
	}

	// The other way around too: a visitor learns nothing of the shop by its circuit.
	@Test
	void keepsTheSessionsOutOfTheFailuresOfTheShop() {
		fail(null);

		assertThat(this.circuits.of(SESSION).make(() -> "still goes")).isEqualTo("still goes");
	}

	@Test
	void throwsAwayTheOnesNobodyUses() {
		fail(SESSION);
		this.clock.advance(ProviderCircuits.KEPT.minusSeconds(1));
		this.circuits.of(ANOTHER);
		assertThat(this.circuits.readings()).hasSize(3);

		this.clock.advance(Duration.ofSeconds(1));

		assertThat(this.circuits.readings()).extracting(Reading::session).containsExactly(null, ANOTHER);
		assertThat(this.circuits.of(SESSION).reading().state()).isEqualTo("CLOSED");
	}

	private void fail(String labSession) {
		for (int time = 0; time < 5; time++) {
			catchThrowable(() -> this.circuits.of(labSession).make(() -> {
				throw new ProviderNotAnsweringException(ProviderAttempt.Outcome.FAILED, "out");
			}));
		}
	}

}
