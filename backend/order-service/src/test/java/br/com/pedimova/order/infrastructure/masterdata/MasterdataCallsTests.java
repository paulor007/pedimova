package br.com.pedimova.order.infrastructure.masterdata;

import java.time.Duration;

import br.com.pedimova.order.infrastructure.masterdata.MasterdataCalls.NoAnswerException;
import br.com.pedimova.order.infrastructure.masterdata.MasterdataCalls.Reading;
import org.awaitility.Awaitility;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowable;

/*
 * What whoever watches the platform reads of the circuit, while the calls go on.
 */
class MasterdataCallsTests {

	private final MasterdataCalls calls = new MasterdataCalls();

	@Test
	void tellsHowTheLastCallsWent() {
		this.calls.make(() -> "answered");
		fail(1);

		// The one that failed was made three times.
		assertThat(this.calls.reading()).isEqualTo(new Reading("masterdata-service", "CLOSED", 4, 3));
	}

	// The monitoring never says that it is open when it is ready to try again. With no
	// other call, nobody but the clock would move it.
	@Test
	void opensAndTriesAgainByItself() {
		fail(2);
		assertThat(this.calls.reading()).isEqualTo(new Reading("masterdata-service", "OPEN", 5, 5));

		Awaitility.await()
			.atMost(Duration.ofSeconds(15))
			.untilAsserted(() -> assertThat(this.calls.reading().state()).isEqualTo("HALF_OPEN"));
	}

	private void fail(int times) {
		for (int time = 0; time < times; time++) {
			catchThrowable(() -> this.calls.make(() -> {
				throw new NoAnswerException("out", null);
			}));
		}
	}

}
