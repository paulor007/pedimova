package br.com.pedimova.order.api.model.input;

import br.com.pedimova.order.domain.model.PaymentMethod;
import jakarta.validation.ConstraintValidator;
import jakarta.validation.ConstraintValidatorContext;

/**
 * Looks at the token beside the payment method, and points at the token. A method left
 * out is refused by its own rule.
 */
class CardTokenWithCardValidator implements ConstraintValidator<CardTokenWithCard, OrderInput> {

	@Override
	public boolean isValid(OrderInput input, ConstraintValidatorContext context) {
		if (input.paymentMethod() == null
				|| (input.paymentMethod() == PaymentMethod.CARD) == (input.cardToken() != null)) {
			return true;
		}
		context.disableDefaultConstraintViolation();
		context.buildConstraintViolationWithTemplate(context.getDefaultConstraintMessageTemplate())
			.addPropertyNode("cardToken")
			.addConstraintViolation();
		return false;
	}

}
