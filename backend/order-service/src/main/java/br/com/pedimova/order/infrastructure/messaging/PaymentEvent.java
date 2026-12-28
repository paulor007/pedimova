package br.com.pedimova.order.infrastructure.messaging;

import java.time.Instant;
import java.util.Objects;
import java.util.UUID;

import br.com.pedimova.order.domain.model.CancellationReason;
import br.com.pedimova.order.domain.model.Refund;

/**
 * What came of the payment of an order, as the payment service tells it through RabbitMQ.
 * A field this service does not use may be there; one it needs may not be missing.
 */
record PaymentEvent(UUID id, String type, Instant occurredAt, Payment payment) {

	PaymentEvent {
		Objects.requireNonNull(id, "id");
		Objects.requireNonNull(type, "type");
		Objects.requireNonNull(occurredAt, "occurredAt");
		Objects.requireNonNull(payment, "payment");
	}

	Refund toRefund() {
		return new Refund(this.occurredAt, Objects.requireNonNull(this.payment.amountCents(), "payment.amountCents"),
				Objects.requireNonNull(this.payment.late(), "payment.late"));
	}

	/**
	 * What the event tells of the payment.
	 *
	 * @param declineReason only in payment.declined
	 * @param late only in refund.completed
	 */
	record Payment(UUID orderId, Long amountCents, DeclineReason declineReason, Boolean late) {

		Payment {
			Objects.requireNonNull(orderId, "payment.orderId");
		}

		CancellationReason toReason() {
			return switch (Objects.requireNonNull(this.declineReason, "payment.declineReason")) {
				case REFUSED -> CancellationReason.PAYMENT_DECLINED;
				case PROVIDER_UNAVAILABLE -> CancellationReason.PROVIDER_UNAVAILABLE;
			};
		}

	}

	enum DeclineReason {

		REFUSED, PROVIDER_UNAVAILABLE

	}

}
