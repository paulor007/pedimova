package br.com.pedimova.ops.core.tracing;

import java.util.Arrays;
import java.util.regex.Pattern;

import io.opentelemetry.api.baggage.Baggage;

/**
 * The session of the lab that something belongs to, by its code, as the baggage of the
 * trace says it (RN26, ADR 0035). Only the gateway puts it there, for who has the key of
 * the session.
 */
public final class LabBaggage {

	/** The header of the baggage, in HTTP and in the messages of RabbitMQ. */
	public static final String HEADER = "baggage";

	/**
	 * What proves to the gateway that a session is of this browser. It is only named here
	 * for the browsers on other origins: no service reads it.
	 */
	public static final String KEY_HEADER = "X-Lab-Session";

	private static final String NAME = "pedimova.lab";

	private static final Pattern CODE = Pattern.compile("lab-[a-z2-7]{16}");

	private LabBaggage() {
	}

	/** The session of the request; null without one. */
	public static String current() {
		return codeOrNull(Baggage.current().getEntryValue(NAME));
	}

	/**
	 * The session in the header of a message, which nothing here has read yet.
	 * @param header as in pedimova.lab=lab-7f3kq2m5xw4tb6ha; may be null
	 */
	public static String in(Object header) {
		if (header == null) {
			return null;
		}
		return Arrays.stream(header.toString().split(","))
			.map(String::strip)
			.filter((entry) -> entry.startsWith(NAME + "="))
			.map((entry) -> entry.substring(NAME.length() + 1).split(";", 2)[0].strip())
			.findFirst()
			.map(LabBaggage::codeOrNull)
			.orElse(null);
	}

	private static String codeOrNull(String code) {
		return (code != null && CODE.matcher(code).matches()) ? code : null;
	}

}
