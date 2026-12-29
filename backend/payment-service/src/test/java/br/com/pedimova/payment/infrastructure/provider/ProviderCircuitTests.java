package br.com.pedimova.payment.infrastructure.provider;

import br.com.pedimova.payment.domain.exception.ProviderNotAnsweringException;
import br.com.pedimova.payment.domain.model.ProviderAttempt;
import br.com.pedimova.payment.infrastructure.provider.ProviderCircuit.Reading;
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

	private void fail(int times) {
		for (int time = 0; time < times; time++) {
			catchThrowable(() -> this.circuit.make(() -> {
				throw new ProviderNotAnsweringException(ProviderAttempt.Outcome.FAILED, "out");
			}));
		}
	}

}
