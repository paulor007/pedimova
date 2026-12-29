package br.com.pedimova.payment.infrastructure.provider;

import java.time.Duration;

import br.com.pedimova.payment.domain.exception.ProviderNotAnsweringException;
import br.com.pedimova.payment.domain.model.ProviderAttempt;
import br.com.pedimova.payment.infrastructure.provider.ProviderCircuit.Reading;
import org.awaitility.Awaitility;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowable;

/*
 * What whoever watches the platform reads of the circuit, while the calls go on.
 */
class ProviderCircuitTests {

	private final ProviderCircuit circuit = new ProviderCircuit(null);

	@Test
	void tellsHowTheLastCallsWent() {
		this.circuit.make(() -> "answered");
		fail(3);

		assertThat(this.circuit.reading()).isEqualTo(new Reading("payment-provider", null, "CLOSED", 4, 3));
	}

	@Test
	void tellsThatItOpened() {
		fail(5);

		assertThat(this.circuit.reading()).isEqualTo(new Reading("payment-provider", null, "OPEN", 5, 5));
	}

	// The monitoring never says that it is open when it is ready to try again. With no
	// other call, nobody but the clock would move it.
	@Test
	void triesAgainByItself() {
		fail(5);

		Awaitility.await()
			.atMost(Duration.ofSeconds(15))
			.untilAsserted(() -> assertThat(this.circuit.reading().state()).isEqualTo("HALF_OPEN"));
	}

	private void fail(int times) {
		for (int time = 0; time < times; time++) {
			catchThrowable(() -> this.circuit.make(() -> {
				throw new ProviderNotAnsweringException(ProviderAttempt.Outcome.FAILED, "out");
			}));
		}
	}

}
