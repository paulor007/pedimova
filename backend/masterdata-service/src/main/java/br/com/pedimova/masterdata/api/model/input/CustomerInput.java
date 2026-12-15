package br.com.pedimova.masterdata.api.model.input;

import br.com.pedimova.masterdata.domain.model.CustomerKind;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/**
 * What a client sends to create or change a customer. The limits are those of the
 * customer table (migration V4), checked here first so that each field gets its own
 * message. The document, the phone and the CEP go as they are stored, without
 * punctuation; the document is checked against the kind by {@link ValidDocument}.
 *
 * <p>
 * The e-mail follows the format of Bean Validation and, in addition, that of the table: a
 * single @ and no spaces, so that no e-mail accepted here is refused by the database.
 */
@ValidDocument
public record CustomerInput(@NotNull CustomerKind kind, @NotBlank @Size(max = 150) String name,
		@NotBlank String document, @NotBlank @Size(max = 254) @Email(regexp = "(?U)[^@\\s]+@[^@\\s]+") String email,
		@NotNull @Pattern(regexp = "[0-9]{10,11}") String phone, @NotNull @Valid AddressInput address) {

}
