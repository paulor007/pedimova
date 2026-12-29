package br.com.pedimova.order.domain.model;

/**
 * The orders in one situation.
 *
 * @param orders how many they are
 * @param totalCents the sum of their totals
 */
public record StatusTotal(OrderStatus status, long orders, long totalCents) {
}
