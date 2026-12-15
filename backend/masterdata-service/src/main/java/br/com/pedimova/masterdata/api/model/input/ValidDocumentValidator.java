package br.com.pedimova.masterdata.api.model.input;

import jakarta.validation.ConstraintValidator;
import jakarta.validation.ConstraintValidatorContext;

/**
 * Checks {@link ValidDocument} with the rule of the domain, the same one the customer
 * table checks.
 */
class ValidDocumentValidator implements ConstraintValidator<ValidDocument, CustomerInput> {

	// Without a kind or a document there is nothing to compare: @NotNull and
	// @NotBlank already report those fields.
	@Override
	public boolean isValid(CustomerInput input, ConstraintValidatorContext context) {
		if (input.kind() == null || input.document() == null || input.document().isBlank()
				|| input.kind().acceptsDocument(input.document())) {
			return true;
		}
		context.disableDefaultConstraintViolation();
		context.buildConstraintViolationWithTemplate(context.getDefaultConstraintMessageTemplate())
			.addPropertyNode("document")
			.addConstraintViolation();
		return false;
	}

}
