package br.com.pedimova.notification.domain.service;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Optional;

import br.com.pedimova.notification.OrderNewsExamples;
import br.com.pedimova.notification.PostgresTestConfiguration;
import br.com.pedimova.notification.domain.model.Notification;
import br.com.pedimova.notification.domain.model.NotificationStatus;
import br.com.pedimova.notification.domain.model.OrderNews;
import br.com.pedimova.notification.domain.repository.Notifications;
import br.com.pedimova.notification.domain.service.NotificationService.NextTry;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatExceptionOfType;
import static org.assertj.core.api.Assertions.within;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.BDDMockito.willDoNothing;
import static org.mockito.BDDMockito.willThrow;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;

/*
 * The attempts at an e-mail (RN14, RN18, RF25), with the database and without a mail
 * server: here it takes or refuses what the test says.
 */
@SpringBootTest
@Import(PostgresTestConfiguration.class)
@ExtendWith(OutputCaptureExtension.class)
class NotificationServiceTests {

	private final OrderNews news = OrderNewsExamples.paid();

	@Autowired
	private NotificationService service;

	@MockitoSpyBean
	private Notifications notifications;

	@MockitoBean
	private CustomerMail customerMail;

	@Test
	void writesDownTheMailThatWasSent() {
		assertThat(this.service.tell(this.news)).isEmpty();

		Notification sent = theNotification();
		assertThat(sent.id()).isEqualTo(this.news.eventId());
		assertThat(sent.orderNumber()).isEqualTo(1042);
		assertThat(sent.kind()).isEqualTo(this.news.kind());
		assertThat(sent.status()).isEqualTo(NotificationStatus.SENT);
		assertThat(sent.attempts()).isEqualTo(1);
		assertThat(sent.nextTryAt()).isNull();
	}

	// RabbitMQ may deliver the same event again.
	@Test
	void sendsEachMailOnce() {
		this.service.tell(this.news);

		assertThat(this.service.tell(this.news)).isEmpty();

		verify(this.customerMail, times(1)).send(this.news);
		assertThat(theNotification().attempts()).isEqualTo(1);
	}

	// Five attempts, with the pauses of the settings between them.
	@Test
	void waitsLongerAfterEachFailureUntilItGivesUp() {
		theServerRefuses();

		for (Duration pause : List.of(Duration.ofSeconds(10), Duration.ofSeconds(30), Duration.ofMinutes(2),
				Duration.ofMinutes(5))) {
			Optional<NextTry> nextTry = this.service.tell(this.news);

			Notification waiting = theNotification();
			assertThat(nextTry).hasValue(new NextTry(waiting.attempts(), waiting.attempts(), pause));
			assertThat(waiting.status()).isEqualTo(NotificationStatus.RETRYING);
			assertThat(waiting.nextTryAt()).isCloseTo(Instant.now().plus(pause), within(Duration.ofSeconds(5)));
		}
		assertThatExceptionOfType(NotificationGivenUpException.class).isThrownBy(() -> this.service.tell(this.news));

		assertThat(theNotification().status()).isEqualTo(NotificationStatus.FAILED);
		assertThat(theNotification().attempts()).isEqualTo(5);
		assertThat(theNotification().nextTryAt()).isNull();
	}

	@Test
	void sendsInALaterAttempt() {
		theServerRefuses();
		this.service.tell(this.news);
		willDoNothing().given(this.customerMail).send(any());

		assertThat(this.service.tell(this.news)).isEmpty();

		assertThat(theNotification().status()).isEqualTo(NotificationStatus.SENT);
		assertThat(theNotification().attempts()).isEqualTo(2);
	}

	// A person takes it out of the dead letter queue: one more attempt, which counts.
	@Test
	void sendsAMailThatWasGivenUpWhenItsMessageComesBack() {
		theServerRefuses();
		for (int attempt = 1; attempt <= 4; attempt++) {
			this.service.tell(this.news);
		}
		assertThatExceptionOfType(NotificationGivenUpException.class).isThrownBy(() -> this.service.tell(this.news));
		assertThatExceptionOfType(NotificationGivenUpException.class).isThrownBy(() -> this.service.tell(this.news));
		willDoNothing().given(this.customerMail).send(any());

		this.service.tell(this.news);

		assertThat(theNotification().status()).isEqualTo(NotificationStatus.SENT);
		assertThat(theNotification().attempts()).isEqualTo(7);
	}

	// The mail left and the database did not write it down: the message comes back, and
	// the mail goes again. Better twice than never.
	@Test
	void sendsAgainWhatItCouldNotWriteDown() {
		willThrow(new DataAccessResourceFailureException("down")).willCallRealMethod()
			.given(this.notifications)
			.record(any(), any(), anyInt(), any());

		assertThatExceptionOfType(DataAccessResourceFailureException.class)
			.isThrownBy(() -> this.service.tell(this.news));
		this.service.tell(this.news);

		verify(this.customerMail, times(2)).send(this.news);
		assertThat(theNotification().status()).isEqualTo(NotificationStatus.SENT);
	}

	@Test
	void neverSaysToWhomInTheLog(CapturedOutput output) {
		theServerRefuses();

		this.service.tell(this.news);

		assertThat(output).contains("Attempt 1 at the e-mail ORDER_PAID of the order 1042 failed: Refused")
			.doesNotContain(OrderNewsExamples.EMAIL)
			.doesNotContain("Ana Lima");
		assertThat(this.news.toString()).doesNotContain(OrderNewsExamples.EMAIL).doesNotContain("Ana Lima");
	}

	private void theServerRefuses() {
		willThrow(new MailNotSentException("Refused")).given(this.customerMail).send(any());
	}

	private Notification theNotification() {
		return this.notifications.findOf(this.news).orElseThrow();
	}

}
