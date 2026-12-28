package br.com.pedimova.notification.api.model;

import java.time.Instant;
import java.util.UUID;

import br.com.pedimova.notification.domain.model.Notification;
import br.com.pedimova.notification.domain.model.NotificationKind;
import br.com.pedimova.notification.domain.model.NotificationStatus;

/**
 * An e-mail to the customer of an order. It does not say to which address: who reads the
 * orders may not read the customers.
 *
 * @param nextTryAt when the next attempt is due; null when there is none
 * @param createdAt when it was first attempted
 * @param updatedAt when it was last attempted
 */
public record NotificationModel(UUID id, NotificationKind kind, NotificationStatus status, int attempts,
		Instant nextTryAt, Instant createdAt, Instant updatedAt) {

	public static NotificationModel of(Notification notification) {
		return new NotificationModel(notification.id(), notification.kind(), notification.status(),
				notification.attempts(), notification.nextTryAt(), notification.createdAt(), notification.updatedAt());
	}

}
