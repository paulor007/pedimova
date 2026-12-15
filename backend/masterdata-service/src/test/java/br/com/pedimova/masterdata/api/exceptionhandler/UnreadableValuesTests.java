package br.com.pedimova.masterdata.api.exceptionhandler;

import static org.assertj.core.api.Assertions.assertThat;

import java.math.BigDecimal;

import tools.jackson.core.JacksonException;
import tools.jackson.databind.exc.InvalidFormatException;
import tools.jackson.databind.exc.MismatchedInputException;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.mock.http.MockHttpInputMessage;

/*
 * The field of a body that could not be read, as a JSON Pointer (RFC 6901),
 * and what the field takes, without the value that was sent.
 */
class UnreadableValuesTests {

	private static HttpMessageNotReadableException unreadable(JacksonException cause) {
		return new HttpMessageNotReadableException("Failed to read request", cause,
				new MockHttpInputMessage(new byte[0]));
	}

	@ParameterizedTest
	@CsvSource({ "minimumStock, #/minimumStock", "a/b, #/a~1b", "a~b, #/a~0b", "~/, #/~0~1" })
	void escapesTheNameOfEachStep(String name, String pointer) {
		MismatchedInputException cause = MismatchedInputException.from(null, Integer.class, "not a number");
		cause.prependPath(new Object(), name);

		assertThat(UnreadableValues.problemOf(unreadable(cause)))
			.hasValueSatisfying((problem) -> assertThat(problem.pointer()).isEqualTo(pointer));
	}

	@Test
	void pointsIntoNestedObjectsAndLists() {
		MismatchedInputException cause = MismatchedInputException.from(null, String.class, "not text");
		cause.prependPath(new Object(), "street");
		cause.prependPath(new Object(), 2);
		cause.prependPath(new Object(), "addresses");

		assertThat(UnreadableValues.problemOf(unreadable(cause)))
			.hasValue(new FieldProblem("#/addresses/2/street", UnreadableValues.TYPE, "Use text"));
	}

	@Test
	void namesTheConstantsOfAListWithoutTheValueSent() {
		InvalidFormatException cause = InvalidFormatException.from(null, "not one of the values", "ROBOT", Kind.class);
		cause.prependPath(new Object(), "kind");

		assertThat(UnreadableValues.problemOf(unreadable(cause)))
			.hasValue(new FieldProblem("#/kind", UnreadableValues.ENUM, "Use one of: PERSON, COMPANY"));
	}

	@Test
	void saysWhatAFieldOfAnotherKindTakes() {
		MismatchedInputException cause = MismatchedInputException.from(null, BigDecimal.class, "not a decimal");
		cause.prependPath(new Object(), "priceCents");

		assertThat(UnreadableValues.problemOf(unreadable(cause)))
			.hasValue(new FieldProblem("#/priceCents", UnreadableValues.TYPE, "The value does not fit this field"));
	}

	@Test
	void pointsAtNothingWithoutAPath() {
		MismatchedInputException cause = MismatchedInputException.from(null, Integer.class, "empty body");

		assertThat(UnreadableValues.problemOf(unreadable(cause))).isEmpty();
	}

	private enum Kind {

		PERSON, COMPANY

	}

}
