package br.com.pedimova.payment.api.controller;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Arrays;
import java.util.Base64;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * Knows whether a confirmation is really of the provider: only it and this service have
 * the secret that signs it. The signature covers the id, the moment and the body, as
 * Standard Webhooks says; one that is too old is refused, so that nobody sends again
 * later what they saw go by.
 */
@Component
class ProviderSignature {

	private static final Duration TOLERANCE = Duration.ofMinutes(5);

	private static final String ALGORITHM = "HmacSHA256";

	private final SecretKeySpec key;

	private final Clock clock;

	ProviderSignature(@Value("${pedimova.provider.webhook-secret}") String secret, Clock clock) {
		this.key = new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), ALGORITHM);
		this.clock = clock;
	}

	/**
	 * Whether one of the signatures, separated by spaces, is right: there are two while
	 * the secret is being changed.
	 */
	boolean isOf(String id, String timestamp, byte[] body, String signatures) {
		if (id == null || timestamp == null || signatures == null || !isRecent(timestamp)) {
			return false;
		}
		byte[] expected = ("v1," + sign(id, timestamp, body)).getBytes(StandardCharsets.UTF_8);
		return Arrays.stream(signatures.split(" "))
			.anyMatch((signature) -> MessageDigest.isEqual(expected, signature.getBytes(StandardCharsets.UTF_8)));
	}

	private boolean isRecent(String timestamp) {
		try {
			Instant sent = Instant.ofEpochSecond(Long.parseLong(timestamp));
			return Duration.between(sent, this.clock.instant()).abs().compareTo(TOLERANCE) <= 0;
		}
		catch (NumberFormatException | ArithmeticException | java.time.DateTimeException ex) {
			return false;
		}
	}

	private String sign(String id, String timestamp, byte[] body) {
		try {
			Mac mac = Mac.getInstance(ALGORITHM);
			mac.init(this.key);
			mac.update((id + "." + timestamp + ".").getBytes(StandardCharsets.UTF_8));
			return Base64.getEncoder().encodeToString(mac.doFinal(body));
		}
		catch (GeneralSecurityException ex) {
			throw new IllegalStateException(ex);
		}
	}

}
