package br.com.pedimova.inventory.domain.model;

import java.time.Instant;
import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;

/**
 * A row of the stock_item table: the copy of a product and its balance. The copy belongs
 * to the masterdata service and is written straight to the row when its news arrive;
 * nothing here changes it.
 */
@Entity
public class StockItem {

	@Id
	private UUID productId;

	@Column(updatable = false)
	private String sku;

	@Column(updatable = false)
	private String name;

	@Column(updatable = false)
	private int minimumStock;

	@Column(updatable = false)
	private boolean active;

	@Column(updatable = false)
	private long productVersion;

	@Column(updatable = false)
	private Instant deletedAt;

	private int physical;

	private int reserved;

	// The database calculates it. Here it only sorts and filters the lists; the
	// number itself comes from getAvailable, which follows a change at once.
	@Column(insertable = false, updatable = false)
	private int available;

	private Instant useRegisteredAt;

	// JPA builds the object empty and then fills its fields from the row.
	protected StockItem() {
	}

	public UUID getProductId() {
		return this.productId;
	}

	public String getSku() {
		return this.sku;
	}

	public String getName() {
		return this.name;
	}

	public int getMinimumStock() {
		return this.minimumStock;
	}

	public boolean isActive() {
		return this.active;
	}

	/** Units in the warehouse; a reservation does not change it (RN08). */
	public int getPhysical() {
		return this.physical;
	}

	/** Units promised to orders. */
	public int getReserved() {
		return this.reserved;
	}

	/** What new orders can still take (RN06). */
	public int getAvailable() {
		return this.physical - this.reserved;
	}

	public StockAlert getAlert() {
		return StockAlert.of(getAvailable(), this.minimumStock);
	}

}
