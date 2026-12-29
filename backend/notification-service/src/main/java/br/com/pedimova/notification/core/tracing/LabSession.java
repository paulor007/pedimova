package br.com.pedimova.notification.core.tracing;

import java.util.regex.Pattern;

import io.opentelemetry.api.baggage.Baggage;

/**
 * The session of the lab that an order belongs to, by its code, as in
 * lab-7f3kq2m5xw4tb6ha (RN26, ADR 0035). It comes in the baggage of each message.
 */
public final class LabSession {

	private static final Pattern CODE = Pattern.compile("lab-[a-z2-7]{16}");

	private LabSession() {
	}

	/** The session of what this thread is doing; null for nearly everything. */
	public static String current() {
		String code = Baggage.current().getEntryValue("pedimova.lab");
		return (code != null && CODE.matcher(code).matches()) ? code : null;
	}

}
