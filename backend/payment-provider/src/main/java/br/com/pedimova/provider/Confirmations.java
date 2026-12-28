package br.com.pedimova.provider;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.time.Instant;
import java.util.Base64;
import java.util.Optional;
import java.util.UUID;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import tools.jackson.databind.json.JsonMapper;

import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

/**
 * Takes the confirmations to who charged. Each one is sent until it is received, after 1,
 * 2, 4 seconds and so on, up to a minute between two of them, and is given up on after
 * some twenty minutes: who charged asks about the charge before closing it, and learns
 * then. It is signed as Standard Webhooks says, so that who receives it knows whose it
 * is.
 */
@Component
class Confirmations {

	private static final int LAST_TRY = 25;

	private static final Logger logger = LoggerFactory.getLogger(Confirmations.class);

	private final JdbcClient jdbcClient;

	private final JsonMapper jsonMapper;

	private final RestClient whoCharges;

	private final ProviderProperties.Webhook webhook;

	Confirmations(JdbcClient jdbcClient, JsonMapper jsonMapper, RestClient.Builder builder,
			ProviderProperties properties) {
		this.jdbcClient = jdbcClient;
		this.jsonMapper = jsonMapper;
		this.whoCharges = builder.build();
		this.webhook = properties.webhook();
	}

	/** Sends those whose time has come. */
	void sendWaiting() {
		for (Optional<Confirmation> next = next(); next.isPresent(); next = next()) {
			send(next.get());
		}
	}

	// Its next time is set before it goes: if the provider stops halfway, the
	// confirmation is sent again.
	private Optional<Confirmation> next() {
		return this.jdbcClient.sql("""
				UPDATE confirmation
				SET tries = tries + 1,
				    next_try_at = CASE WHEN tries + 1 < :last
				        THEN now() + make_interval(secs => least(60, power(2, tries))) END
				WHERE id = (
				    SELECT id FROM confirmation WHERE next_try_at <= now()
				    ORDER BY next_try_at, id LIMIT 1 FOR UPDATE SKIP LOCKED
				)
				RETURNING id, reference, transaction_id, result, occurred_at
				""").param("last", LAST_TRY).query(Confirmation.class).optional();
	}

	private void send(Confirmation confirmation) {
		String id = confirmation.id().toString();
		String timestamp = String.valueOf(Instant.now().getEpochSecond());
		byte[] body = this.jsonMapper.writeValueAsBytes(confirmation);
		try {
			this.whoCharges.post()
				.uri(this.webhook.address())
				.contentType(MediaType.APPLICATION_JSON)
				.header("webhook-id", id)
				.header("webhook-timestamp", timestamp)
				.header("webhook-signature", "v1," + signature(id, timestamp, body))
				.body(body)
				.retrieve()
				.toBodilessEntity();
		}
		catch (RestClientException ex) {
			logger.warn("The confirmation {} was not received: {}", id, ex.getClass().getSimpleName());
			return;
		}
		this.jdbcClient.sql("UPDATE confirmation SET next_try_at = NULL, received_at = now() WHERE id = ?")
			.param(confirmation.id())
			.update();
	}

	private String signature(String id, String timestamp, byte[] body) {
		try {
			Mac mac = Mac.getInstance("HmacSHA256");
			mac.init(new SecretKeySpec(this.webhook.secret().getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
			mac.update((id + "." + timestamp + ".").getBytes(StandardCharsets.UTF_8));
			return Base64.getEncoder().encodeToString(mac.doFinal(body));
		}
		catch (GeneralSecurityException ex) {
			throw new IllegalStateException(ex);
		}
	}

	/** What is sent, in JSON. */
	record Confirmation(UUID id, UUID reference, String transactionId, String result, Instant occurredAt) {

	}

}
