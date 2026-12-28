package br.com.pedimova.masterdata.api.model.input;

import java.util.Set;
import java.util.UUID;

import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/**
 * The customer and the products a new order names. The limit is that of the items of an
 * order.
 */
public record OrderRecordsInput(@NotNull UUID customerId, @NotEmpty @Size(max = 50) Set<@NotNull UUID> productIds) {
}
