package br.com.pedimova.order.api.model.input;

import java.lang.annotation.Documented;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

import jakarta.validation.Constraint;
import jakarta.validation.Payload;

/**
 * No product appears twice among the items: the units go together in one item.
 */
@Documented
@Target({ ElementType.FIELD, ElementType.PARAMETER })
@Retention(RetentionPolicy.RUNTIME)
@Constraint(validatedBy = EachProductOnceValidator.class)
@interface EachProductOnce {

	String message() default "must have each product only once";

	Class<?>[] groups() default {};

	Class<? extends Payload>[] payload() default {};

}
