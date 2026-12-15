package br.com.pedimova.masterdata.api.exceptionhandler;

/**
 * A field of a request that a rule refused, in the shape of the example in RFC 9457: a
 * JSON Pointer to the field, the rule that refused it and a description. The screens
 * choose their own message from the field and the rule.
 */
public record FieldProblem(String pointer, String code, String detail) {

	static FieldProblem of(String field, String code, String detail) {
		return new FieldProblem(pointerTo(field), code, detail);
	}

	// Bean Validation names a nested field with dots and indexes, as in
	// address.postalCode or items[0].sku; a JSON Pointer (RFC 6901) separates
	// every step with a slash: #/address/postalCode, #/items/0/sku.
	static String pointerTo(String field) {
		return "#/" + field.replace("[", ".").replace("]", "").replace('.', '/');
	}

}
