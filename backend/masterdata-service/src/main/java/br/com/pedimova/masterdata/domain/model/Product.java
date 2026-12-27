package br.com.pedimova.masterdata.domain.model;

import java.time.Instant;
import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Version;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.SourceType;
import org.hibernate.annotations.UpdateTimestamp;
import org.hibernate.annotations.UuidGenerator;

/**
 * A row of the product table. The column of each field follows from its name (priceCents
 * is price_cents); Hibernate checks them all when the service starts. There are no
 * setters: a product changes only through the methods that say what happens to it.
 */
@Entity
public class Product {

	// Time-ordered (version 7), like the default of the table, but made here:
	// Hibernate needs the id before the insert to keep the entity in memory.
	@Id
	@UuidGenerator(style = UuidGenerator.Style.VERSION_7)
	private UUID id;

	private String sku;

	private String name;

	private String description;

	// Stored by name ("KITCHEN"), never by position: a new category in the
	// middle of the list would otherwise change the meaning of every row.
	@Enumerated(EnumType.STRING)
	private ProductCategory category;

	private long priceCents;

	private int minimumStock;

	private boolean active = true;

	// When an order or a stock movement first used the product; null means never.
	// Only registerUse() of the service writes it, straight to the row: a change
	// made over older data never touches it.
	@Column(insertable = false, updatable = false)
	private Instant inUseSince;

	// Both dates come from the clock of the database, like the defaults of the
	// table: one clock for every row, whoever writes it.
	@CreationTimestamp(source = SourceType.DB)
	private Instant createdAt;

	@UpdateTimestamp(source = SourceType.DB)
	private Instant updatedAt;

	// Hibernate adds 1 at every change and writes the change only if the row
	// still has the version read: a change made in between is not overwritten.
	@Version
	private long version;

	// JPA builds the object empty and then fills its fields from the row.
	protected Product() {
	}

	/** A new product, active, with the data a person filled in. */
	public Product(ProductData data) {
		apply(data);
	}

	/** Takes the data a person changed. */
	public void update(ProductData data) {
		apply(data);
	}

	public void activate() {
		this.active = true;
	}

	public void deactivate() {
		this.active = false;
	}

	// Private, so that the constructor never calls a method that a subclass,
	// such as a proxy made by Hibernate, could replace. Spaces around the name
	// and the description are left out; the SKU arrives already checked.
	private void apply(ProductData data) {
		this.sku = data.sku();
		this.name = data.name().strip();
		this.description = data.description().strip();
		this.category = data.category();
		this.priceCents = data.priceCents();
		this.minimumStock = data.minimumStock();
	}

	public UUID getId() {
		return this.id;
	}

	public String getSku() {
		return this.sku;
	}

	public String getName() {
		return this.name;
	}

	public String getDescription() {
		return this.description;
	}

	public ProductCategory getCategory() {
		return this.category;
	}

	public long getPriceCents() {
		return this.priceCents;
	}

	public int getMinimumStock() {
		return this.minimumStock;
	}

	public boolean isActive() {
		return this.active;
	}

	/** An order or a stock movement already used it, so it stays for good (RN17). */
	public boolean isInUse() {
		return this.inUseSince != null;
	}

	public Instant getCreatedAt() {
		return this.createdAt;
	}

	public Instant getUpdatedAt() {
		return this.updatedAt;
	}

	public long getVersion() {
		return this.version;
	}

}
