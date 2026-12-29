package br.com.pedimova.order.api.model;

import java.util.UUID;

/**
 * How many orders a customer has, for the list of customers (T07).
 */
public record CustomerOrdersModel(UUID customerId, long orders) {
}
