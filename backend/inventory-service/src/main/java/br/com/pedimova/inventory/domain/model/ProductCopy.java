package br.com.pedimova.inventory.domain.model;

import java.util.UUID;

/**
 * What the stock keeps of a product, as the masterdata service tells it.
 *
 * @param version the version of the product: of two copies, the higher is the newer
 */
public record ProductCopy(UUID id, String sku, String name, int minimumStock, boolean active, long version) {

}
