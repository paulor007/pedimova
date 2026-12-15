package br.com.pedimova.masterdata.api.exceptionhandler;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/*
 * The pointer of each field refused, as a screen reads it to place the
 * message next to the field: a JSON Pointer, with a slash between steps.
 */
class FieldProblemTests {

	@ParameterizedTest
	@CsvSource({ "sku, #/sku", "address.postalCode, #/address/postalCode", "items[0].sku, #/items/0/sku" })
	void pointsAtTheFieldWithAJsonPointer(String field, String pointer) {
		assertThat(FieldProblem.of(field, "NotBlank", "must not be blank").pointer()).isEqualTo(pointer);
	}

}
