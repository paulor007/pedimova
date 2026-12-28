package br.com.pedimova.notification;

import java.io.IOException;
import java.io.OutputStream;
import java.io.UncheckedIOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.Arrays;
import java.util.Date;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import br.com.pedimova.notification.core.security.AccessProfile;
import com.nimbusds.jose.JOSEException;
import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.JOSEObjectType;
import com.nimbusds.jose.crypto.MACSigner;
import com.nimbusds.jose.crypto.RSASSASigner;
import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.RSAKey;
import com.nimbusds.jose.jwk.gen.RSAKeyGenerator;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.PlainJWT;
import com.nimbusds.jwt.SignedJWT;
import com.sun.net.httpserver.HttpServer;

/**
 * A stand-in for the Keycloak realm in the tests: an RSA key of its own, published at the
 * address of a JWK Set as Keycloak publishes it, and access tokens signed with it in the
 * shape of the realm's. The service checks them with the same decoder it uses against
 * Keycloak: the keys come over HTTP, and the signature, the issuer, the audience and the
 * validity are checked for real. One instance serves every test of the run.
 */
public final class TestIdentityProvider {

	public static final String AUDIENCE = "pedimova-notifications";

	private static final String KEYS_PATH = "/realms/pedimova/protocol/openid-connect/certs";

	private static final TestIdentityProvider INSTANCE = new TestIdentityProvider();

	private final RSAKey key;

	// Same key id, another key: a token signed with it must fail the check.
	private final RSAKey impostor;

	private final String issuer;

	private final String jwkSetUri;

	private TestIdentityProvider() {
		try {
			this.key = new RSAKeyGenerator(2048).keyID("test-key").generate();
			this.impostor = new RSAKeyGenerator(2048).keyID("test-key").generate();
			HttpServer server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
			byte[] keys = new JWKSet(this.key.toPublicJWK()).toString().getBytes(StandardCharsets.UTF_8);
			server.createContext(KEYS_PATH, (exchange) -> {
				exchange.getResponseHeaders().set("Content-Type", "application/json");
				exchange.sendResponseHeaders(200, keys.length);
				try (OutputStream body = exchange.getResponseBody()) {
					body.write(keys);
				}
			});
			server.start();
			String root = "http://127.0.0.1:" + server.getAddress().getPort();
			this.issuer = root + "/realms/pedimova";
			this.jwkSetUri = root + KEYS_PATH;
		}
		catch (JOSEException ex) {
			throw new IllegalStateException(ex);
		}
		catch (IOException ex) {
			throw new UncheckedIOException(ex);
		}
	}

	public static String issuer() {
		return INSTANCE.issuer;
	}

	public static String jwkSetUri() {
		return INSTANCE.jwkSetUri;
	}

	/**
	 * A valid access token with some profiles, valid for an hour.
	 * @param profiles the realm roles of the account
	 * @return the token, as it goes after Bearer
	 */
	public static String tokenFor(AccessProfile... profiles) {
		return sign(claimsFor(Arrays.stream(profiles).map(AccessProfile::name).toArray(String[]::new)).build());
	}

	/**
	 * The claims of a valid access token of the realm, to change before signing.
	 * @param roles the realm roles, as Keycloak writes them in realm_access.roles
	 * @return the claims of a token issued now and valid for an hour
	 */
	public static JWTClaimsSet.Builder claimsFor(String... roles) {
		Instant now = Instant.now();
		return new JWTClaimsSet.Builder().issuer(INSTANCE.issuer)
			.audience(AUDIENCE)
			.subject(UUID.randomUUID().toString())
			.issueTime(Date.from(now))
			.notBeforeTime(Date.from(now))
			.expirationTime(Date.from(now.plus(Duration.ofHours(1))))
			.jwtID(UUID.randomUUID().toString())
			.claim("azp", "pedimova-web")
			.claim("typ", "Bearer")
			.claim("preferred_username", "test-user")
			.claim("realm_access", Map.of("roles", List.of(roles)));
	}

	/**
	 * Signs claims with the key of the provider, as Keycloak does.
	 * @param claims the claims of the token
	 * @return the token
	 */
	public static String sign(JWTClaimsSet claims) {
		return sign(claims, INSTANCE.key);
	}

	/**
	 * Signs claims with a key the provider does not publish, under the key id it does.
	 * @param claims the claims of the token
	 * @return a token whose signature does not hold
	 */
	public static String signWithAnotherKey(JWTClaimsSet claims) {
		return sign(claims, INSTANCE.impostor);
	}

	/**
	 * A token without a signature (alg none).
	 * @param claims the claims of the token
	 * @return the token
	 */
	public static String unsigned(JWTClaimsSet claims) {
		return new PlainJWT(claims).serialize();
	}

	/**
	 * A token signed with HMAC, with the public key of the provider as the secret: the
	 * confusion of algorithms that a decoder must refuse.
	 * @param claims the claims of the token
	 * @return the token
	 */
	public static String signWithHmacOverThePublicKey(JWTClaimsSet claims) {
		try {
			byte[] secret = INSTANCE.key.toPublicJWK().toJSONString().getBytes(StandardCharsets.UTF_8);
			SignedJWT jwt = new SignedJWT(new JWSHeader.Builder(JWSAlgorithm.HS256).keyID("test-key").build(), claims);
			jwt.sign(new MACSigner(secret));
			return jwt.serialize();
		}
		catch (JOSEException ex) {
			throw new IllegalStateException(ex);
		}
	}

	private static String sign(JWTClaimsSet claims, RSAKey key) {
		try {
			SignedJWT jwt = new SignedJWT(
					new JWSHeader.Builder(JWSAlgorithm.RS256).keyID(key.getKeyID()).type(JOSEObjectType.JWT).build(),
					claims);
			jwt.sign(new RSASSASigner(key));
			return jwt.serialize();
		}
		catch (JOSEException ex) {
			throw new IllegalStateException(ex);
		}
	}

}
