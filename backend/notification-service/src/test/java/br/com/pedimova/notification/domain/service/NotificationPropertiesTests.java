package br.com.pedimova.notification.domain.service;

import java.time.Duration;
import java.util.List;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;
import static org.assertj.core.api.Assertions.assertThatNoException;

/*
 * A pause without its queue would lose the message that should wait in it.
 */
class NotificationPropertiesTests {

	private static final Duration PAUSE = Duration.ofSeconds(1);

	@Test
	void asksForOnePauseForEachQueue() {
		assertThatNoException()
			.isThrownBy(() -> new NotificationProperties("a@pedimova.test", List.of(PAUSE, PAUSE, PAUSE, PAUSE)));
		assertThatIllegalArgumentException()
			.isThrownBy(() -> new NotificationProperties("a@pedimova.test", List.of(PAUSE, PAUSE, PAUSE)));
		assertThatIllegalArgumentException().isThrownBy(() -> new NotificationProperties("a@pedimova.test", null));
	}

	@Test
	void refusesAPauseOfNothingAndNoSender() {
		assertThatIllegalArgumentException().isThrownBy(
				() -> new NotificationProperties("a@pedimova.test", List.of(PAUSE, PAUSE, PAUSE, Duration.ZERO)));
		assertThatIllegalArgumentException()
			.isThrownBy(() -> new NotificationProperties(" ", List.of(PAUSE, PAUSE, PAUSE, PAUSE)));
	}

}
