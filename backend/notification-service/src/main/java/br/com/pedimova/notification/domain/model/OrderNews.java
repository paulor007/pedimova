package br.com.pedimova.notification.domain.model;

import java.time.Instant;
import java.util.UUID;

/**
 * What happened to an order, with what its customer is told.
 *
 * @param eventId the id of the event, the same however many times it comes
 * @param occurredAt when it happened, which is not when the e-mail leaves
 * @param trackingCode only of a shipped order, and only when the carrier gave one
 * @param cancellationReason only of a cancelled order
 * @param paid only of a cancelled order: whether there is money to give back
 */
public record OrderNews(UUID eventId, NotificationKind kind, Instant occurredAt, UUID orderId, long orderNumber,
		String customerName, String customerEmail, long totalCents, String trackingCode,
		CancellationReason cancellationReason, boolean paid) {

	// Without the customer, so that no log ever has it.
	@Override
	public String toString() {
		return "OrderNews[eventId=" + this.eventId + ", kind=" + this.kind + ", orderNumber=" + this.orderNumber + "]";
	}

}
