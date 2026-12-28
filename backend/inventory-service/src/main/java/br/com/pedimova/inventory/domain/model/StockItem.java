package br.com.pedimova.inventory.domain.model;

import java.time.Instant;
import java.util.UUID;

import br.com.pedimova.inventory.domain.exception.InsufficientStockException;
import br.com.pedimova.inventory.domain.exception.StockLimitException;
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

	/** The limit of the table, stock_item_physical_in_range. */
	static final int MOST_UNITS = 1_000_000_000;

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

	/** Notes that the masterdata service confirmed the use, which is never undone. */
	public void confirmUse() {
		if (this.useRegisteredAt == null) {
			this.useRegisteredAt = Instant.now();
		}
	}

	/**
	 * Refuses an adjustment that this balance cannot take: units promised to orders do
	 * not leave (RN06, RN09), and there is a limit to what a warehouse holds.
	 */
	public void check(Adjustment adjustment) {
		if (getAvailable() + adjustment.change() < 0) {
			throw new InsufficientStockException();
		}
		if (this.physical + adjustment.change() > MOST_UNITS) {
			throw new StockLimitException(MOST_UNITS);
		}
	}

	/** Takes the adjustment, or refuses it as check() does. */
	public void adjust(Adjustment adjustment) {
		check(adjustment);
		this.physical += adjustment.change();
	}

	/**
	 * Promises units to an order: they stay in the warehouse and are no longer available
	 * (RN08).
	 */
	public void reserve(int quantity) {
		if (getAvailable() < quantity) {
			throw new IllegalStateException("There are not that many units available");
		}
		this.reserved += quantity;
	}

	/** Takes back a promise: the units are available again. */
	public void release(int quantity) {
		if (this.reserved < quantity) {
			throw new IllegalStateException("There are not that many units reserved");
		}
		this.reserved -= quantity;
	}

	/**
	 * Keeps a promise: the units leave the warehouse (RN08). They were no longer
	 * available, so what is available stays the same.
	 */
	public void deduct(int quantity) {
		release(quantity);
		this.physical -= quantity;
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

	/**
	 * Whether the masterdata service already knows that this product is in use (RN17).
	 */
	public boolean isUseRegistered() {
		return this.useRegisteredAt != null;
	}

	/** Units in the warehouse; only shipping an order takes its units out (RN08). */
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
