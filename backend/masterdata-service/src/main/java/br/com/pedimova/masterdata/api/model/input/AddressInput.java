package br.com.pedimova.masterdata.api.model.input;

import br.com.pedimova.masterdata.domain.model.BrazilianState;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/**
 * The delivery address a client sends with a customer. The limits are those of the
 * customer table (migration V4); the complement is the only field that may be left out.
 */
public record AddressInput(@NotNull @Pattern(regexp = "[0-9]{8}") String postalCode,
		@NotBlank @Size(max = 120) String street, @NotBlank @Size(max = 20) String number,
		@Size(max = 60) String complement, @NotBlank @Size(max = 80) String district,
		@NotBlank @Size(max = 80) String city, @NotNull BrazilianState state) {

}
