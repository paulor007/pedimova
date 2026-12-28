package br.com.pedimova.order.api.model.input;

import java.lang.annotation.Documented;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

import jakarta.validation.Constraint;
import jakarta.validation.Payload;

/**
 * An order by card brings the token of the card, and one by PIX brings none.
 */
@Documented
@Target(ElementType.TYPE)
@Retention(RetentionPolicy.RUNTIME)
@Constraint(validatedBy = CardTokenWithCardValidator.class)
@interface CardTokenWithCard {

	String message() default "must come with CARD, and only with it";

	Class<?>[] groups() default {};

	Class<? extends Payload>[] payload() default {};

}
