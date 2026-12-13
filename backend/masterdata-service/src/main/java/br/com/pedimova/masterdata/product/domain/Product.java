package br.com.pedimova.masterdata.product.domain;

import java.time.Instant;
import java.util.UUID;

import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;

/**
 * A row of the product table. The column of each field follows from its name (priceCents
 * is price_cents); Hibernate checks them all when the service starts. There are no
 * setters: nothing changes a product yet.
 */
@Entity
public class Product {

	@Id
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

	private boolean active;

	private Instant createdAt;

	private Instant updatedAt;

	private long version;

	// JPA builds the object empty and then fills its fields from the row.
	protected Product() {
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
