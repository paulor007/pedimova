package br.com.pedimova.ops.infrastructure.messaging;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.springframework.amqp.core.Message;

/**
 * The trace of a message, from the header that carries it (W3C Trace Context).
 */
final class TraceIds {

	static final String TRACE_PARENT = "traceparent";

	private static final Pattern FORMAT = Pattern.compile("[0-9a-f]{2}-([0-9a-f]{32})-[0-9a-f]{16}-[0-9a-f]{2}");

	private TraceIds() {
	}

	/** The id Jaeger finds the trace by, or null when the message has none. */
	static String of(Message message) {
		Object header = message.getMessageProperties().getHeader(TRACE_PARENT);
		Matcher matcher = FORMAT.matcher(String.valueOf(header));
		return matcher.matches() ? matcher.group(1) : null;
	}

}
