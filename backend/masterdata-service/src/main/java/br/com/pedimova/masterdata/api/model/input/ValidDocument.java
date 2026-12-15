package br.com.pedimova.masterdata.api.model.input;

import java.lang.annotation.Documented;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

import jakarta.validation.Constraint;
import jakarta.validation.Payload;

/**
 * The document of a customer is the one of its kind, with check digits that add up
 * (RN17): a CPF for a person, a CNPJ for a company. The rule reads two fields, so it goes
 * on the class, and the error points at the document, with the code ValidDocument.
 */
@Documented
@Target(ElementType.TYPE)
@Retention(RetentionPolicy.RUNTIME)
@Constraint(validatedBy = ValidDocumentValidator.class)
public @interface ValidDocument {

	String message() default "must be the CPF of a PERSON or the CNPJ of a COMPANY, without punctuation and with valid check digits";

	Class<?>[] groups() default {};

	Class<? extends Payload>[] payload() default {};

}
