package br.com.pedimova.masterdata.api.exceptionhandler;

/**
 * A field of a request that a rule refused, in the shape of the example in RFC 9457: a
 * JSON Pointer to the field, the rule that refused it and a description. The screens
 * choose their own message from the field and the rule.
 */
public record FieldProblem(String pointer, String code, String detail) {

	static FieldProblem of(String field, String code, String detail) {
		return new FieldProblem("#/" + field, code, detail);
	}

}
