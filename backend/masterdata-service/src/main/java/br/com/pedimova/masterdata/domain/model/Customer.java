package br.com.pedimova.masterdata.domain.model;

import java.time.Instant;
import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.Embedded;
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
 * A row of the customer table, with the delivery address in its own columns. As in
 * Product, there are no setters: a customer changes only through the methods that say
 * what happens to it.
 */
@Entity
public class Customer {

	@Id
	@UuidGenerator(style = UuidGenerator.Style.VERSION_7)
	private UUID id;

	@Enumerated(EnumType.STRING)
	private CustomerKind kind;

	private String name;

	private String document;

	private String email;

	private String phone;

	@Embedded
	private Address address;

	private boolean active = true;

	// When an order or a stock movement first used the customer; null means never.
	// Only registerUse() of the service writes it, straight to the row: a change
	// made over older data never touches it.
	@Column(insertable = false, updatable = false)
	private Instant inUseSince;

	@CreationTimestamp(source = SourceType.DB)
	private Instant createdAt;

	@UpdateTimestamp(source = SourceType.DB)
	private Instant updatedAt;

	// Hibernate adds 1 at every change and writes the change only if the row
	// still has the version read, as in Product.
	@Version
	private long version;

	protected Customer() {
	}

	/** A new customer, active, with the data a person filled in. */
	public Customer(CustomerData data) {
		apply(data);
	}

	/** Takes the data a person changed. */
	public void update(CustomerData data) {
		apply(data);
	}

	public void activate() {
		this.active = true;
	}

	public void deactivate() {
		this.active = false;
	}

	// The spaces around the texts are left out; the document, the e-mail, the
	// phone and the CEP arrive already checked, in the form they are stored.
	private void apply(CustomerData data) {
		this.kind = data.kind();
		this.name = data.name().strip();
		this.document = data.document();
		this.email = data.email();
		this.phone = data.phone();
		this.address = data.address().stripped();
	}

	public UUID getId() {
		return this.id;
	}

	public CustomerKind getKind() {
		return this.kind;
	}

	public String getName() {
		return this.name;
	}

	public String getDocument() {
		return this.document;
	}

	public String getEmail() {
		return this.email;
	}

	public String getPhone() {
		return this.phone;
	}

	public Address getAddress() {
		return this.address;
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
