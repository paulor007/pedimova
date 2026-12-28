package br.com.pedimova.notification.domain.model;

/**
 * Why an order was cancelled, as the orders say it.
 */
public enum CancellationReason {

	INSUFFICIENT_STOCK, PAYMENT_DECLINED, PAYMENT_EXPIRED, PROVIDER_UNAVAILABLE, USER_REQUEST

}
