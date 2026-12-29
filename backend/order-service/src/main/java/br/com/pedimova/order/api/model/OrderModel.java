package br.com.pedimova.order.api.model;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import br.com.pedimova.order.core.security.AccessProfile;
import br.com.pedimova.order.domain.model.CancellationReason;
import br.com.pedimova.order.domain.model.OrderStatus;
import br.com.pedimova.order.domain.model.PaymentMethod;
import br.com.pedimova.order.domain.model.PlatformArea;

/**
 * Everything about an order (T06, RF14).
 *
 * @param labSession the session of the lab it was created in, by its code; null for the
 * others (RN27)
 */
public record OrderModel(UUID id, long number, Instant createdAt, Instant updatedAt, OrderCustomerModel customer,
		List<OrderItemModel> items, int itemCount, long totalCents, PaymentMethod paymentMethod, OrderStatus status,
		CancellationReason cancellationReason, List<OrderChangeModel> history, String trackingCode,
		OrderRefundModel refund, String labSession) {

	/** A product, as it was when the order was created (RN03). */
	public record OrderItemModel(UUID productId, String sku, String productName, int quantity, long unitPriceCents) {
	}

	/**
	 * A status the order went to (RN16). It was a person, with accountName and
	 * accountProfile, or a part of the platform, in area.
	 */
	public record OrderChangeModel(OrderStatus status, Instant at, String accountName, AccessProfile accountProfile,
			PlatformArea area, String note) {
	}

	/** What went back to the customer; late when it was paid after the end (RN22). */
	public record OrderRefundModel(Instant at, long amountCents, boolean late) {
	}

}
