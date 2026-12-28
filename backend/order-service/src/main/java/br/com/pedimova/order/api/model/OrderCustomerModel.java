package br.com.pedimova.order.api.model;

import java.util.UUID;

/**
 * The customer of an order, with the name of the day it was created. The e-mail the order
 * keeps stays out: STOCK_CLERK reads the orders, and not the customers.
 */
public record OrderCustomerModel(UUID id, String name) {
}
