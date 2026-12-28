package br.com.pedimova.inventory.api.model.input;

import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

import jakarta.validation.Constraint;
import jakarta.validation.Payload;

/**
 * The direction is one that the type may take: an entry comes in and a loss goes out.
 */
@Target(ElementType.TYPE)
@Retention(RetentionPolicy.RUNTIME)
@Constraint(validatedBy = ValidDirectionValidator.class)
@interface ValidDirection {

	String message() default "must be IN for ENTRY and OUT for LOSS";

	Class<?>[] groups() default {};

	Class<? extends Payload>[] payload() default {};

}
