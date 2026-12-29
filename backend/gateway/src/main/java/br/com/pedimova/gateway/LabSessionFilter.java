package br.com.pedimova.gateway;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Collections;
import java.util.Enumeration;
import java.util.List;
import java.util.regex.Pattern;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletRequestWrapper;
import jakarta.servlet.http.HttpServletResponse;

import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Says to the services which session of the lab a call belongs to (RN26, ADR 0035). The
 * browser proves it with the key of the session, which nobody else has and which stops
 * here. What goes on is the code of the session, in the baggage of the trace (W3C
 * Baggage): it comes from the key and does not lead back to it, so whoever reads the code
 * on an order cannot act in that session.
 *
 * <p>
 * The services believe the baggage. That is why any that comes from outside is dropped,
 * and why this runs before anything reads the request, the traces included.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
class LabSessionFilter extends OncePerRequestFilter {

	static final String KEY_HEADER = "X-Lab-Session";

	static final String BAGGAGE_HEADER = "baggage";

	/** What the baggage calls the code of the session by. */
	static final String BAGGAGE_NAME = "pedimova.lab";

	// As the ops service makes them: 32 bytes drawn at random, in Base64 for addresses.
	private static final Pattern KEY = Pattern.compile("[A-Za-z0-9_-]{43}");

	private static final String LETTERS = "abcdefghijklmnopqrstuvwxyz234567";

	private static final int CODE_LENGTH = 16;

	@Override
	protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
			throws ServletException, IOException {
		String key = request.getHeader(KEY_HEADER);
		boolean known = key != null && KEY.matcher(key).matches();
		chain.doFilter(new WithLabSession(request, known ? codeOf(key) : null), response);
	}

	/**
	 * The code of a session, as in lab-7f3kq2m9xw4tb6ha: the first 80 bits of the SHA-256
	 * of its key. The ops service finds it in the same way when the session starts.
	 */
	static String codeOf(String key) {
		byte[] digest;
		try {
			digest = MessageDigest.getInstance("SHA-256").digest(key.getBytes(StandardCharsets.US_ASCII));
		}
		catch (NoSuchAlgorithmException ex) {
			throw new IllegalStateException("Every Java has SHA-256", ex);
		}
		StringBuilder code = new StringBuilder("lab-");
		for (int letter = 0; letter < CODE_LENGTH; letter++) {
			// Five bits for each letter, wherever they are among the bytes.
			int bit = letter * 5;
			int pair = ((digest[bit / 8] & 0xff) << 8) | (digest[bit / 8 + 1] & 0xff);
			code.append(LETTERS.charAt((pair >> (11 - bit % 8)) & 31));
		}
		return code.toString();
	}

	/**
	 * The request as the rest of the gateway sees it, without the key and with no baggage
	 * but this one.
	 */
	private static final class WithLabSession extends HttpServletRequestWrapper {

		private final String baggage;

		WithLabSession(HttpServletRequest request, String code) {
			super(request);
			this.baggage = (code != null) ? BAGGAGE_NAME + "=" + code : null;
		}

		@Override
		public String getHeader(String name) {
			if (BAGGAGE_HEADER.equalsIgnoreCase(name)) {
				return this.baggage;
			}
			return KEY_HEADER.equalsIgnoreCase(name) ? null : super.getHeader(name);
		}

		@Override
		public Enumeration<String> getHeaders(String name) {
			if (BAGGAGE_HEADER.equalsIgnoreCase(name) || KEY_HEADER.equalsIgnoreCase(name)) {
				String value = getHeader(name);
				return Collections.enumeration((value != null) ? List.of(value) : List.of());
			}
			return super.getHeaders(name);
		}

		@Override
		public Enumeration<String> getHeaderNames() {
			List<String> names = Collections.list(super.getHeaderNames());
			names.removeIf((name) -> BAGGAGE_HEADER.equalsIgnoreCase(name) || KEY_HEADER.equalsIgnoreCase(name));
			if (this.baggage != null) {
				names.add(BAGGAGE_HEADER);
			}
			return Collections.enumeration(names);
		}

	}

}
