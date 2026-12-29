package br.com.pedimova.payment.infrastructure.messaging;

import java.util.Objects;
import java.util.UUID;

import br.com.pedimova.payment.domain.model.PaymentMethod;
import br.com.pedimova.payment.domain.model.PaymentRequest;

/**
 * An event of the order service about an order, as it comes from RabbitMQ. A field this
 * service does not use may be there; one it needs may not be missing.
 */
record OrderEvent(UUID id, String type, Order order) {

	OrderEvent {
		Objects.requireNonNull(id, "id");
		Objects.requireNonNull(type, "type");
		Objects.requireNonNull(order, "order");
	}

	/**
	 * What the event tells of the order.
	 *
	 * @param paid only in order.cancelled: whether the order was already paid. Those
	 * written before there were payments do not have it, and were not
	 */
	record Order(UUID id, Long number, Long totalCents, PaymentMethod paymentMethod, String cardToken, Boolean paid) {

		Order {
			Objects.requireNonNull(id, "order.id");
			Objects.requireNonNull(number, "order.number");
		}

		PaymentRequest toRequest(String labSession) {
			return new PaymentRequest(this.id, this.number,
					Objects.requireNonNull(this.paymentMethod, "order.paymentMethod"),
					Objects.requireNonNull(this.totalCents, "order.totalCents"), this.cardToken, labSession);
		}

		boolean wasPaid() {
			return Boolean.TRUE.equals(this.paid);
		}

		@Override
		public String toString() {
			return "Order[number=" + this.number + "]";
		}

	}

}
