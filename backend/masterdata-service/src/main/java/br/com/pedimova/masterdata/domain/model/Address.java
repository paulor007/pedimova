package br.com.pedimova.masterdata.domain.model;

import jakarta.persistence.Embeddable;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;

/**
 * The delivery address of a customer (T08). It has no identity of its own: its columns
 * live in the row of the customer, and a change replaces it as a whole.
 *
 * @param postalCode the CEP, eight digits without punctuation
 * @param number text, because addresses have numbers such as S/N or 120-A
 * @param complement optional: null when there is none
 */
@Embeddable
public record Address(String postalCode, String street, String number, String complement, String district, String city,
		@Enumerated(EnumType.STRING) BrazilianState state) {

	/**
	 * The same address without the spaces around each text, and without a complement when
	 * it has nothing written.
	 */
	Address stripped() {
		String complement = (this.complement == null || this.complement.isBlank()) ? null : this.complement.strip();
		return new Address(this.postalCode, this.street.strip(), this.number.strip(), complement, this.district.strip(),
				this.city.strip(), this.state);
	}

}
