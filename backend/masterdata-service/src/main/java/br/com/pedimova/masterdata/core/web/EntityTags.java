package br.com.pedimova.masterdata.core.web;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.web.ErrorResponseException;

/**
 * The version of a record as an HTTP entity tag (RFC 9110). A record goes out with ETag
 * "3", its version, and a change comes back with If-Match "3", the version it was made
 * over. The tags are strong, because the version changes with every change of the record:
 * If-Match compares them character by character and never accepts a weak one.
 */
public final class EntityTags {

	/** The answer to a change that does not say which version it was made over. */
	public static final String VERSION_REQUIRED = "If-Match is required, with the ETag of the version read";

	// A quoted whole number, as of() writes it: "0" or "17", never "007". Up to
	// 18 digits, so that it always fits a long.
	private static final Pattern VERSION = Pattern.compile("\"(0|[1-9][0-9]{0,17})\"");

	private EntityTags() {
	}

	public static String of(long version) {
		return "\"" + version + "\"";
	}

	/**
	 * The version an If-Match header names. 428 when it names none: blank, or *, which
	 * would let the change through over any version. 412 when it holds a tag that this
	 * service never gives out, such as a weak one, since it cannot match any version, and
	 * when it holds more than one tag: RFC 9110 allows a list, but the contract of
	 * Pedimova takes exactly one, the version the change was made over.
	 */
	public static long versionIn(String ifMatch) {
		String tag = ifMatch.strip();
		if (tag.isEmpty() || "*".equals(tag)) {
			throw refusal(HttpStatus.PRECONDITION_REQUIRED, VERSION_REQUIRED);
		}
		Matcher matcher = VERSION.matcher(tag);
		if (!matcher.matches()) {
			throw refusal(HttpStatus.PRECONDITION_FAILED,
					"If-Match does not hold the ETag of a version, such as \"3\"");
		}
		return Long.parseLong(matcher.group(1));
	}

	private static ErrorResponseException refusal(HttpStatus status, String detail) {
		return new ErrorResponseException(status, ProblemDetail.forStatusAndDetail(status, detail), null);
	}

}
