package br.com.pedimova.order.api.model.input;

import java.util.List;
import java.util.Objects;
import java.util.UUID;

import br.com.pedimova.order.api.model.input.OrderInput.OrderItemInput;
import jakarta.validation.ConstraintValidator;
import jakarta.validation.ConstraintValidatorContext;

/**
 * Looks for a product that appears twice. An item or a product left out is refused by its
 * own rule.
 */
class EachProductOnceValidator implements ConstraintValidator<EachProductOnce, List<OrderItemInput>> {

	@Override
	public boolean isValid(List<OrderItemInput> items, ConstraintValidatorContext context) {
		if (items == null) {
			return true;
		}
		List<UUID> products = items.stream()
			.filter(Objects::nonNull)
			.map(OrderItemInput::productId)
			.filter(Objects::nonNull)
			.toList();
		return products.stream().distinct().count() == products.size();
	}

}
