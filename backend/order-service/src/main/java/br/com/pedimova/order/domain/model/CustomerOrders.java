package br.com.pedimova.order.domain.model;

import java.util.UUID;

/**
 * How many orders a customer has, in any situation.
 */
public record CustomerOrders(UUID customerId, long orders) {
}
