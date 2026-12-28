package br.com.pedimova.notification.domain.model;

import java.time.Instant;
import java.util.UUID;

/**
 * An e-mail to the customer of an order, sent or attempted (RF25).
 *
 * @param id the event that told the news; also the Message-ID of the e-mail
 * @param nextTryAt when the next attempt is due; null when there is none
 */
public record Notification(UUID id, long orderNumber, NotificationKind kind, NotificationStatus status, int attempts,
		Instant nextTryAt, Instant createdAt, Instant updatedAt) {
}
