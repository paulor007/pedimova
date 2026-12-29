package br.com.pedimova.notification.domain.service;

import java.time.Clock;
import java.time.Duration;
import java.util.List;
import java.util.Optional;

import br.com.pedimova.notification.core.tracing.LabSession;
import br.com.pedimova.notification.domain.model.Notification;
import br.com.pedimova.notification.domain.model.NotificationStatus;
import br.com.pedimova.notification.domain.model.OrderNews;
import br.com.pedimova.notification.domain.repository.Notifications;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.stereotype.Service;

/**
 * Tells the customers of what happened to their orders (RF24), and keeps a record of each
 * attempt (RF25). An e-mail that fails is tried again, with longer and longer pauses, and
 * the order never waits for it (RN18).
 */
@Service
@EnableConfigurationProperties(NotificationProperties.class)
public class NotificationService {

	private static final Logger logger = LoggerFactory.getLogger(NotificationService.class);

	private final Notifications notifications;

	private final CustomerMail customerMail;

	private final List<Duration> pauses;

	private final Clock clock;

	NotificationService(Notifications notifications, CustomerMail customerMail, NotificationProperties properties,
			Clock clock) {
		this.notifications = notifications;
		this.customerMail = customerMail;
		this.pauses = properties.pauses();
		this.clock = clock;
	}

	public List<Notification> findByOrderNumber(long orderNumber) {
		return this.notifications.findByOrderNumber(orderNumber);
	}

	/**
	 * Makes one attempt to tell the news, unless the customer already knows (RN14). No
	 * transaction is open during it: a mail server may take seconds. If this service
	 * stops after the server took the e-mail and before that is written down, the e-mail
	 * goes again, with the same Message-ID.
	 * @return the attempt to make later, when this one failed; empty when there is
	 * nothing left to do
	 * @throws NotificationGivenUpException when the last attempt failed
	 */
	public Optional<NextTry> tell(OrderNews news) {
		Optional<Notification> last = this.notifications.findOf(news);
		if (last.isPresent() && last.get().status() == NotificationStatus.SENT) {
			return Optional.empty();
		}
		int attempts = last.map(Notification::attempts).orElse(0) + 1;
		try {
			this.customerMail.send(news);
		}
		catch (MailNotSentException ex) {
			logger.warn("Attempt {} at the e-mail {} of the order {} failed: {}", attempts, news.kind(),
					news.orderNumber(), ex.getMessage());
			return Optional.of(tryLater(news, attempts));
		}
		this.notifications.record(news, NotificationStatus.SENT, attempts, null);
		return Optional.empty();
	}

	private NextTry tryLater(OrderNews news, int attempts) {
		if (attempts > this.pauses.size()) {
			this.notifications.record(news, NotificationStatus.FAILED, attempts, null);
			throw new NotificationGivenUpException(attempts);
		}
		// Who is in the lab waits to see the message given up: always the shortest pause,
		// in its own queue, where every message waits for the same time.
		int queue = (LabSession.current() != null) ? 1 : attempts;
		Duration pause = this.pauses.get(queue - 1);
		this.notifications.record(news, NotificationStatus.RETRYING, attempts, this.clock.instant().plus(pause));
		return new NextTry(attempts, queue, pause);
	}

	/**
	 * An attempt to make later.
	 *
	 * @param afterAttempt how many attempts failed until now
	 * @param queue where to wait for it: the first retry queue, the second...
	 * @param pause how long to wait for it
	 */
	public record NextTry(int afterAttempt, int queue, Duration pause) {
	}

}
