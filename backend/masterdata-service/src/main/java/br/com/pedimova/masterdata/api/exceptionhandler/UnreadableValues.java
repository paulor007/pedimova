package br.com.pedimova.masterdata.api.exceptionhandler;

import java.util.Arrays;
import java.util.List;
import java.util.Optional;
import java.util.stream.Collectors;

import tools.jackson.core.JacksonException;
import tools.jackson.databind.exc.InvalidFormatException;
import tools.jackson.databind.exc.MismatchedInputException;

import org.springframework.http.converter.HttpMessageNotReadableException;

/**
 * Finds the field of a body that Jackson could not read, and says what the field takes.
 * The rules are named like those of Bean Validation, so that a screen handles both in the
 * same way: Enum for a value out of a fixed list, Type for a value of another kind, such
 * as text or a fraction where a whole number goes.
 */
final class UnreadableValues {

	static final String ENUM = "Enum";

	static final String TYPE = "Type";

	private UnreadableValues() {
	}

	static Optional<FieldProblem> problemOf(HttpMessageNotReadableException ex) {
		if (!(ex.getCause() instanceof MismatchedInputException mismatch) || mismatch.getPath().isEmpty()) {
			return Optional.empty();
		}
		String pointer = pointerTo(mismatch.getPath());
		Class<?> target = mismatch.getTargetType();
		if (mismatch instanceof InvalidFormatException && target != null && target.isEnum()) {
			return Optional.of(new FieldProblem(pointer, ENUM, "Use one of: " + constantsOf(target)));
		}
		return Optional.of(new FieldProblem(pointer, TYPE, expectedKindOf(target)));
	}

	// RFC 6901: each step of the path is a property name or a list index, and a name
	// writes ~ as ~0 and / as ~1, so that a slash inside a name is not a step.
	private static String pointerTo(List<JacksonException.Reference> path) {
		return path.stream()
			.map((step) -> (step.getPropertyName() != null) ? escaped(step.getPropertyName())
					: String.valueOf(step.getIndex()))
			.collect(Collectors.joining("/", "#/", ""));
	}

	private static String escaped(String name) {
		return name.replace("~", "~0").replace("/", "~1");
	}

	private static String constantsOf(Class<?> type) {
		return Arrays.stream(type.getEnumConstants())
			.map((constant) -> ((Enum<?>) constant).name())
			.collect(Collectors.joining(", "));
	}

	private static String expectedKindOf(Class<?> target) {
		if (target == Integer.class || target == Long.class || target == int.class || target == long.class) {
			return "Use a whole number";
		}
		if (target == String.class) {
			return "Use text";
		}
		if (target == Boolean.class || target == boolean.class) {
			return "Use true or false";
		}
		return "The value does not fit this field";
	}

}
