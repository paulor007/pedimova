package br.com.pedimova.inventory.api.model.input;

import jakarta.validation.ConstraintValidator;
import jakarta.validation.ConstraintValidatorContext;

/**
 * Checks the direction against the type and puts the refusal on the direction field. A
 * field left out is refused by its own rule.
 */
class ValidDirectionValidator implements ConstraintValidator<ValidDirection, AdjustmentInput> {

	@Override
	public boolean isValid(AdjustmentInput input, ConstraintValidatorContext context) {
		if (input.type() == null || input.direction() == null || input.type().mayGo(input.direction())) {
			return true;
		}
		context.disableDefaultConstraintViolation();
		context.buildConstraintViolationWithTemplate(context.getDefaultConstraintMessageTemplate())
			.addPropertyNode("direction")
			.addConstraintViolation();
		return false;
	}

}
