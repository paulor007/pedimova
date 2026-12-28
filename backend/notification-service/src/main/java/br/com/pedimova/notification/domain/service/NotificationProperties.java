package br.com.pedimova.notification.domain.service;

import java.time.Duration;
import java.util.List;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.util.Assert;

/**
 * How the customers are told of their orders.
 *
 * @param sender the address the e-mails come from
 * @param pauses how long to wait after each failed attempt, one for each queue where a
 * message waits (rabbitmq/definitions.json); after the attempt that follows the last one,
 * the e-mail is given up
 */
@ConfigurationProperties("pedimova.notifications")
public record NotificationProperties(String sender, List<Duration> pauses) {

	private static final int RETRY_QUEUES = 4;

	public NotificationProperties {
		Assert.hasText(sender, "pedimova.notifications.sender is the address the e-mails come from");
		Assert.isTrue(pauses != null && pauses.size() == RETRY_QUEUES,
				() -> "pedimova.notifications.pauses has one pause for each of the " + RETRY_QUEUES + " retry queues");
		Assert.isTrue(pauses.stream().allMatch(Duration::isPositive),
				"pedimova.notifications.pauses are longer than nothing");
		pauses = List.copyOf(pauses);
	}

}
