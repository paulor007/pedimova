package br.com.pedimova.ops.domain.model;

import java.util.Arrays;
import java.util.Optional;

/**
 * The events of the platform, with the name each one has in its message and the service
 * that tells it.
 */
public enum EventType {

	PRODUCT_CREATED("product.created", PlatformService.MASTERDATA),

	PRODUCT_UPDATED("product.updated", PlatformService.MASTERDATA),

	PRODUCT_DELETED("product.deleted", PlatformService.MASTERDATA),

	ORDER_CREATED("order.created", PlatformService.ORDERS),

	STOCK_RESERVED("stock.reserved", PlatformService.INVENTORY),

	STOCK_REJECTED("stock.rejected", PlatformService.INVENTORY),

	PAYMENT_REQUESTED("payment.requested", PlatformService.ORDERS),

	PAYMENT_APPROVED("payment.approved", PlatformService.PAYMENTS),

	PAYMENT_DECLINED("payment.declined", PlatformService.PAYMENTS),

	PAYMENT_EXPIRED("payment.expired", PlatformService.PAYMENTS),

	ORDER_PAID("order.paid", PlatformService.ORDERS),

	ORDER_SHIPPED("order.shipped", PlatformService.ORDERS),

	ORDER_DELIVERED("order.delivered", PlatformService.ORDERS),

	ORDER_CANCELLED("order.cancelled", PlatformService.ORDERS),

	REFUND_COMPLETED("refund.completed", PlatformService.PAYMENTS);

	private final String messageType;

	private final PlatformService source;

	EventType(String messageType, PlatformService source) {
		this.messageType = messageType;
		this.source = source;
	}

	/** The name in the message, as in order.created. */
	public String messageType() {
		return this.messageType;
	}

	/** The service that tells it. */
	public PlatformService source() {
		return this.source;
	}

	/** The event of a message, or empty when none has that name. */
	public static Optional<EventType> named(String messageType) {
		return Arrays.stream(values()).filter((type) -> type.messageType.equals(messageType)).findFirst();
	}

}
