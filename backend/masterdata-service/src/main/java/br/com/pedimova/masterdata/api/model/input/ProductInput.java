package br.com.pedimova.masterdata.api.model.input;

import br.com.pedimova.masterdata.domain.model.ProductCategory;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;

/**
 * What a client sends to create or change a product. The limits are those of the table
 * (migration V3), checked here first so that each field gets its own message. Numbers are
 * wrapper types: a field left out arrives as null and is refused, instead of becoming 0.
 */
public record ProductInput(@NotNull @Size(max = 32) @Pattern(regexp = "[A-Z0-9]+(-[A-Z0-9]+)*") String sku,
		@NotBlank @Size(max = 120) String name, @NotNull @Size(max = 2000) String description,
		@NotNull ProductCategory category, @NotNull @PositiveOrZero Long priceCents,
		@NotNull @PositiveOrZero Integer minimumStock) {

}
