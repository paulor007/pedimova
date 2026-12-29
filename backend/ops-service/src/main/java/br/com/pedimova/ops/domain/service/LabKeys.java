package br.com.pedimova.ops.domain.service;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.util.Base64;

/**
 * The key of a session of the lab, and the code that comes from it (ADR 0035). The key is
 * given once, to the browser that started the session, and is kept nowhere. The gateway
 * finds the code again from the key that comes with a call; nobody goes from the code
 * back to the key.
 */
final class LabKeys {

	private static final int KEY_BYTES = 32;

	private static final int CODE_LENGTH = 16;

	private static final String LETTERS = "abcdefghijklmnopqrstuvwxyz234567";

	private static final SecureRandom random = new SecureRandom();

	private LabKeys() {
	}

	/** A key that nobody can guess. */
	static String newKey() {
		byte[] bytes = new byte[KEY_BYTES];
		random.nextBytes(bytes);
		return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
	}

	/**
	 * The first 80 bits of the SHA-256 of a key, five in each letter: the same as
	 * LabSessionFilter in the gateway.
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

}
