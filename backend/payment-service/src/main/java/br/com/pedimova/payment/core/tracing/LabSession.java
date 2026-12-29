package br.com.pedimova.payment.core.tracing;

import java.util.regex.Pattern;

import io.opentelemetry.api.baggage.Baggage;
import io.opentelemetry.context.Context;

/**
 * The session of the lab that something belongs to, by its code, as in
 * lab-7f3kq2m9xw4tb6ha (RN26, ADR 0035). It goes in the baggage of the trace, over HTTP
 * and in the messages of RabbitMQ. Only the gateway puts it there, for who has the key of
 * the session.
 */
public final class LabSession {

	/**
	 * What proves to the gateway that a session of the lab is of this browser (ADR 0035).
	 * It is only named here for the browsers on other origins: no service reads it.
	 */
	public static final String KEY_HEADER = "X-Lab-Session";

	private static final String NAME = "pedimova.lab";

	private static final Pattern CODE = Pattern.compile("lab-[a-z2-7]{16}");

	private LabSession() {
	}

	/** The session of what this thread is doing; null for nearly everything. */
	public static String current() {
		String code = Baggage.current().getEntryValue(NAME);
		return (code != null && CODE.matcher(code).matches()) ? code : null;
	}

	/**
	 * The same context, in this session.
	 * @param code null when there is none, and then nothing changes
	 */
	public static Context in(Context context, String code) {
		return (code != null) ? context.with(Baggage.builder().put(NAME, code).build()) : context;
	}

	/**
	 * What the baggage header of a message says of this session.
	 * @param code never null
	 */
	public static String baggageOf(String code) {
		return NAME + "=" + code;
	}

}
