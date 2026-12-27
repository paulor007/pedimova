package br.com.pedimova.gateway;

import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.Date;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import com.nimbusds.jose.JOSEException;
import com.nimbusds.jose.JOSEObjectType;
import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.JWSSigner;
import com.nimbusds.jose.crypto.MACSigner;
import com.nimbusds.jose.crypto.RSASSASigner;
import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.RSAKey;
import com.nimbusds.jose.jwk.gen.RSAKeyGenerator;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.PlainJWT;
import com.nimbusds.jwt.SignedJWT;
import com.sun.net.httpserver.HttpServer;

import org.springframework.test.context.DynamicPropertyRegistry;

/**
 * Stands for the Keycloak realm: publishes a key of its own over HTTP, as Keycloak does,
 * and signs access tokens with it in the shape of the realm's. The gateway checks them
 * with the decoder it uses against Keycloak.
 */
final class TestIdentityProvider {

	private static final String PROPERTIES = "spring.security.oauth2.resourceserver.jwt.";

	private static final String KEYS_PATH = "/realms/pedimova/protocol/openid-connect/certs";

	private static final RSAKey KEY = newKey();

	// Same key id, another key: a token signed with it must fail the check.
	private static final RSAKey IMPOSTOR = newKey();

	private static final String ROOT = start();

	static final String ISSUER = ROOT + "/realms/pedimova";

	private TestIdentityProvider() {
	}

	static void register(DynamicPropertyRegistry registry) {
		register(registry, ROOT);
	}

	/**
	 * Has the gateway trust this provider, and read its keys at another address.
	 * @param registry the properties of the test
	 * @param keysAt the address that should give the keys, as in http://127.0.0.1:8180
	 */
	static void register(DynamicPropertyRegistry registry, String keysAt) {
		registry.add(PROPERTIES + "issuer-uri", () -> ISSUER);
		registry.add(PROPERTIES + "jwk-set-uri", () -> keysAt + KEYS_PATH);
	}

	/**
	 * A valid access token of an account.
	 * @param roles the realm roles of the account
	 * @return the token, as it goes after Bearer
	 */
	static String tokenFor(String... roles) {
		return sign(claimsFor(roles).build());
	}

	static JWTClaimsSet.Builder claimsFor(String... roles) {
		Instant now = Instant.now();
		return new JWTClaimsSet.Builder().issuer(ISSUER)
			.audience("pedimova-masterdata")
			.subject(UUID.randomUUID().toString())
			.issueTime(Date.from(now))
			.expirationTime(Date.from(now.plus(Duration.ofMinutes(2))))
			.claim("azp", "pedimova-web")
			.claim("realm_access", Map.of("roles", List.of(roles)));
	}

	static String sign(JWTClaimsSet claims) {
		return sign(claims, JWSAlgorithm.RS256, signerOf(KEY));
	}

	static String signWithAnotherKey(JWTClaimsSet claims) {
		return sign(claims, JWSAlgorithm.RS256, signerOf(IMPOSTOR));
	}

	/**
	 * Signed with HMAC, with the public key as the secret: the confusion of algorithms a
	 * decoder must refuse.
	 * @param claims the claims of the token
	 * @return the token
	 */
	static String signWithHmacOverThePublicKey(JWTClaimsSet claims) {
		try {
			byte[] secret = KEY.toPublicJWK().toJSONString().getBytes(StandardCharsets.UTF_8);
			return sign(claims, JWSAlgorithm.HS256, new MACSigner(secret));
		}
		catch (JOSEException ex) {
			throw new IllegalStateException(ex);
		}
	}

	static String unsigned(JWTClaimsSet claims) {
		return new PlainJWT(claims).serialize();
	}

	private static String sign(JWTClaimsSet claims, JWSAlgorithm algorithm, JWSSigner signer) {
		try {
			SignedJWT jwt = new SignedJWT(
					new JWSHeader.Builder(algorithm).keyID("test-key").type(JOSEObjectType.JWT).build(), claims);
			jwt.sign(signer);
			return jwt.serialize();
		}
		catch (JOSEException ex) {
			throw new IllegalStateException(ex);
		}
	}

	private static JWSSigner signerOf(RSAKey key) {
		try {
			return new RSASSASigner(key);
		}
		catch (JOSEException ex) {
			throw new IllegalStateException(ex);
		}
	}

	private static RSAKey newKey() {
		try {
			return new RSAKeyGenerator(2048).keyID("test-key").generate();
		}
		catch (JOSEException ex) {
			throw new IllegalStateException(ex);
		}
	}

	private static String start() {
		try {
			HttpServer server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
			byte[] keys = new JWKSet(KEY.toPublicJWK()).toString().getBytes(StandardCharsets.UTF_8);
			server.createContext(KEYS_PATH, (exchange) -> {
				try (exchange) {
					exchange.getResponseHeaders().set("Content-Type", "application/json");
					exchange.sendResponseHeaders(200, keys.length);
					exchange.getResponseBody().write(keys);
				}
			});
			server.start();
			return "http://127.0.0.1:" + server.getAddress().getPort();
		}
		catch (IOException ex) {
			throw new IllegalStateException(ex);
		}
	}

}
