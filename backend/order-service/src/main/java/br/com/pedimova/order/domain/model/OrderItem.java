package br.com.pedimova.order.domain.model;

import java.util.UUID;

import br.com.pedimova.order.domain.model.OrderRecords.ProductCopy;
import jakarta.persistence.Embeddable;

/**
 * A product of an order, with the SKU, the name and the price it had when the order was
 * created (RN03). It never changes, and triggers of the table refuse it.
 */
@Embeddable
public class OrderItem {

	private UUID productId;

	private String sku;

	private String productName;

	private int quantity;

	private long unitPriceCents;

	// JPA builds the object empty and then fills its fields from the row.
	protected OrderItem() {
	}

	OrderItem(ProductCopy product, int quantity) {
		this.productId = product.id();
		this.sku = product.sku();
		this.productName = product.name();
		this.quantity = quantity;
		this.unitPriceCents = product.priceCents();
	}

	long subtotalCents() {
		return Math.multiplyExact(this.unitPriceCents, this.quantity);
	}

	public UUID getProductId() {
		return this.productId;
	}

	public String getSku() {
		return this.sku;
	}

	public String getProductName() {
		return this.productName;
	}

	public int getQuantity() {
		return this.quantity;
	}

	public long getUnitPriceCents() {
		return this.unitPriceCents;
	}

}
