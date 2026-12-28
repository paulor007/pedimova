package br.com.pedimova.inventory.core.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.Date;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Stream;

import br.com.pedimova.inventory.PostgresTestConfiguration;
import br.com.pedimova.inventory.SecurityTestConfiguration;
import br.com.pedimova.inventory.TestIdentityProvider;
import com.nimbusds.jwt.JWTClaimsSet;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.params.provider.ValueSource;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import org.springframework.web.context.WebApplicationContext;

/*
 * The protection of the API with the whole service: the real filter chain, the
 * real decoder reading the keys of TestIdentityProvider over HTTP, the
 * database of Testcontainers. The requests here carry only the token each test
 * gives them; none carries the ADMIN token the other tests send by default.
 *
 * The routes the profiles may call answer what the route answers to an empty
 * or unknown request (200, 400, 404): the request got past the security. The
 * others answer 403 before any validation or reading, so no test here writes
 * to the database.
 */
@SpringBootTest
@Import({ PostgresTestConfiguration.class, SecurityTestConfiguration.class })
class ApiSecurityTests {

	private static final String UNKNOWN = "/" + UUID.randomUUID();

	@Autowired
	private WebApplicationContext context;

	private MockMvcTester mvc;

	@BeforeEach
	void withoutTheDefaultToken() {
		this.mvc = MockMvcTester.from(this.context, (builder) -> builder.apply(springSecurity()).build());
	}

	// What each profile may do, from the matrix of the specification: every
	// route, every profile, the expected answer.
	static Stream<Arguments> matrix() {
		return Stream.of(
				// The four profiles read the stock.
				route(HttpMethod.GET, "/stock/balances", 200, 200, 200, 200),
				route(HttpMethod.GET, "/stock/balances" + UNKNOWN, 404, 404, 404, 404),
				// FINANCE has no access to the stock, besides what the products show.
				route(HttpMethod.GET, "/stock/movements", 200, 200, 200, 403),
				// Only ADMIN and STOCK_CLERK adjust it; without a key and a body, 400.
				route(HttpMethod.POST, "/stock/adjustments", 400, 403, 400, 403),
				// The history is not rewritten by anyone.
				route(HttpMethod.PUT, "/stock/movements" + UNKNOWN, 403, 403, 403, 403),
				route(HttpMethod.DELETE, "/stock/movements" + UNKNOWN, 403, 403, 403, 403),
				// A method no rule names is refused before the service says it has no
				// such route, and so is a route no rule names.
				route(HttpMethod.DELETE, "/stock/balances" + UNKNOWN, 403, 403, 403, 403),
				route(HttpMethod.PUT, "/stock/balances" + UNKNOWN, 403, 403, 403, 403),
				route(HttpMethod.GET, "/internal", 403, 403, 403, 403));
	}

	private static Arguments route(HttpMethod method, String path, int admin, int attendant, int stockClerk,
			int finance) {
		return Arguments.of(method, path, Map.of(AccessProfile.ADMIN, admin, AccessProfile.ATTENDANT, attendant,
				AccessProfile.STOCK_CLERK, stockClerk, AccessProfile.FINANCE, finance));
	}

	@ParameterizedTest(name = "{0} {1}")
	@MethodSource("matrix")
	void letsEachProfileDoOnlyWhatTheMatrixAllows(HttpMethod method, String path,
			Map<AccessProfile, Integer> expected) {
		for (AccessProfile profile : AccessProfile.values()) {
			MvcTestResult result = request(method, path, TestIdentityProvider.tokenFor(profile));
			assertThat(result).as("%s %s as %s", method, path, profile).hasStatus(expected.get(profile));
			if (expected.get(profile) == 403) {
				assertThat(result).as("%s %s as %s", method, path, profile)
					.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
					.hasHeader(HttpHeaders.WWW_AUTHENTICATE, "Bearer error=\"insufficient_scope\"");
				assertThat(result).bodyJson().isLenientlyEqualTo("""
						{
						  "title": "Forbidden",
						  "status": 403,
						  "detail": "The profiles of this account do not allow this request"
						}
						""");
			}
		}
	}

	// An account has exactly one profile: a token with two grants nothing, not
	// even what each of them could do alone.
	@Test
	void grantsNothingToAnAccountWithTwoProfiles() {
		String token = TestIdentityProvider.tokenFor(AccessProfile.STOCK_CLERK, AccessProfile.FINANCE);

		assertThat(request(HttpMethod.GET, "/stock/balances", token)).hasStatus(HttpStatus.FORBIDDEN);
	}

	@ParameterizedTest
	@ValueSource(strings = { "/stock/balances", "/stock/balances",
			"/stock/balances" + "/00000000-0000-0000-0000-000000000000" })
	void refusesARequestWithoutAToken(String path) {
		MvcTestResult result = this.mvc.get().uri(path).exchange();

		assertThat(result).hasStatus(HttpStatus.UNAUTHORIZED)
			.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
			.hasHeader(HttpHeaders.WWW_AUTHENTICATE, "Bearer");
		assertThat(result).bodyJson().isLenientlyEqualTo("""
				{
				  "title": "Unauthorized",
				  "status": 401,
				  "detail": "Send a valid access token of the Pedimova identity provider in the Authorization header"
				}
				""");
	}

	@Test
	void refusesAChangeWithoutAToken() {
		assertThat(this.mvc.post().uri("/stock/adjustments").contentType(MediaType.APPLICATION_JSON).content("{}"))
			.hasStatus(HttpStatus.UNAUTHORIZED);
	}

	// Every way a token can fail its checks gets the same 401, which does not
	// say which check failed.
	static Stream<Arguments> invalidTokens() {
		Instant now = Instant.now();
		return Stream.of(Arguments.of("not a token", "abc.def"),
				Arguments.of("signed with another key",
						TestIdentityProvider.signWithAnotherKey(TestIdentityProvider.claimsFor("ADMIN").build())),
				Arguments.of("expired",
						TestIdentityProvider.sign(TestIdentityProvider.claimsFor("ADMIN")
							.issueTime(Date.from(now.minus(Duration.ofMinutes(10))))
							.notBeforeTime(Date.from(now.minus(Duration.ofMinutes(10))))
							.expirationTime(Date.from(now.minus(Duration.ofMinutes(2))))
							.build())),
				Arguments.of("not valid yet",
						TestIdentityProvider.sign(TestIdentityProvider.claimsFor("ADMIN")
							.notBeforeTime(Date.from(now.plus(Duration.ofMinutes(5))))
							.build())),
				Arguments.of("from another issuer", TestIdentityProvider
					.sign(TestIdentityProvider.claimsFor("ADMIN").issuer("http://127.0.0.1:1/realms/other").build())),
				Arguments.of("from another realm of the same server",
						TestIdentityProvider.sign(TestIdentityProvider.claimsFor("ADMIN")
							.issuer(TestIdentityProvider.issuer().replace("/realms/pedimova", "/realms/master"))
							.build())),
				Arguments.of("for another service",
						TestIdentityProvider
							.sign(TestIdentityProvider.claimsFor("ADMIN").audience("pedimova-orders").build())),
				Arguments.of("an ID token of the web client", TestIdentityProvider
					.sign(TestIdentityProvider.claimsFor("ADMIN").audience("pedimova-web").claim("typ", "ID").build())),
				Arguments.of("without an audience",
						TestIdentityProvider
							.sign(TestIdentityProvider.claimsFor("ADMIN").audience((String) null).build())),
				Arguments.of("without an expiry",
						TestIdentityProvider
							.sign(TestIdentityProvider.claimsFor("ADMIN").expirationTime(null).build())),
				Arguments.of("unsigned (alg none)",
						TestIdentityProvider.unsigned(TestIdentityProvider.claimsFor("ADMIN").build())),
				Arguments.of("signed with HMAC over the public key",
						TestIdentityProvider
							.signWithHmacOverThePublicKey(TestIdentityProvider.claimsFor("ADMIN").build())),
				Arguments.of("with the profiles changed after signing", withRolesChanged(
						TestIdentityProvider.tokenFor(AccessProfile.STOCK_CLERK), List.of("STOCK_CLERK", "ADMIN"))));
	}

	@ParameterizedTest(name = "{0}")
	@MethodSource("invalidTokens")
	void refusesATokenThatFailsItsChecks(String description, String token) {
		MvcTestResult result = request(HttpMethod.GET, "/stock/balances", token);

		assertThat(result).hasStatus(HttpStatus.UNAUTHORIZED)
			.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
			.hasHeader(HttpHeaders.WWW_AUTHENTICATE, "Bearer error=\"invalid_token\"");
		assertThat(result).bodyJson().isLenientlyEqualTo("""
				{
				  "status": 401,
				  "detail": "Send a valid access token of the Pedimova identity provider in the Authorization header"
				}
				""");
		assertThat(result).body().asString().doesNotContain(token);
	}

	// The clocks of two machines are never exactly equal: 15 seconds after its
	// expiry a token still passes, and no more than that.
	@Test
	void toleratesOnlyASmallDifferenceBetweenClocks() {
		assertThat(request(HttpMethod.GET, "/stock/balances", expiredFor(8))).hasStatusOk();
		assertThat(request(HttpMethod.GET, "/stock/balances", expiredFor(20))).hasStatus(HttpStatus.UNAUTHORIZED);
	}

	private static String expiredFor(long seconds) {
		Instant expiry = Instant.now().minusSeconds(seconds);
		return TestIdentityProvider.sign(TestIdentityProvider.claimsFor("ATTENDANT")
			.issueTime(Date.from(expiry.minus(Duration.ofMinutes(2))))
			.notBeforeTime(Date.from(expiry.minus(Duration.ofMinutes(2))))
			.expirationTime(Date.from(expiry))
			.build());
	}

	// Only the realm roles that are one of the four profiles count. A role
	// anywhere else in the token, or written another way, grants nothing:
	// the token is valid, so the answer is 403, not 401.
	static Stream<Arguments> rolesThatGrantNothing() {
		return Stream.of(Arguments.of("no role", TestIdentityProvider.claimsFor()),
				Arguments.of("a default role of Keycloak", TestIdentityProvider.claimsFor("default-roles-pedimova")),
				Arguments.of("the name in lower case", TestIdentityProvider.claimsFor("admin")),
				Arguments.of("the name with the prefix", TestIdentityProvider.claimsFor("ROLE_ADMIN")),
				Arguments.of("a role of a client",
						TestIdentityProvider.claimsFor()
							.claim("resource_access", Map.of("pedimova-web", Map.of("roles", List.of("ADMIN"))))),
				Arguments.of("a roles claim of its own",
						TestIdentityProvider.claimsFor().claim("roles", List.of("ADMIN"))),
				Arguments.of("a scope", TestIdentityProvider.claimsFor().claim("scope", "ADMIN ROLE_ADMIN")),
				Arguments.of("the profiles claim of the ID token",
						TestIdentityProvider.claimsFor().claim("perfis", List.of("ADMIN"))),
				Arguments.of("roles that are not a list",
						TestIdentityProvider.claimsFor().claim("realm_access", Map.of("roles", "ADMIN"))));
	}

	@ParameterizedTest(name = "{0}")
	@MethodSource("rolesThatGrantNothing")
	void grantsNothingForRolesOutsideTheFourProfiles(String description, JWTClaimsSet.Builder claims) {
		String token = TestIdentityProvider.sign(claims.build());

		assertThat(request(HttpMethod.GET, "/stock/balances", token)).hasStatus(HttpStatus.FORBIDDEN);
		assertThat(request(HttpMethod.POST, "/stock/balances", token)).hasStatus(HttpStatus.FORBIDDEN);
	}

	// The token goes in the Authorization header and nowhere else: not in the
	// address, where it would end up in logs and in the history, and not in
	// a form.
	@Test
	void takesTheTokenOnlyFromTheAuthorizationHeader() {
		String token = TestIdentityProvider.tokenFor(AccessProfile.ADMIN);

		assertThat(this.mvc.get().uri("/stock/balances").param("access_token", token))
			.hasStatus(HttpStatus.UNAUTHORIZED);
		assertThat(this.mvc.post()
			.uri("/stock/balances")
			.contentType(MediaType.APPLICATION_FORM_URLENCODED)
			.content("access_token=" + token)).hasStatus(HttpStatus.UNAUTHORIZED);
		assertThat(this.mvc.get().uri("/stock/balances").header(HttpHeaders.COOKIE, "access_token=" + token))
			.hasStatus(HttpStatus.UNAUTHORIZED);
		assertThat(this.mvc.get()
			.uri("/stock/balances")
			.header(HttpHeaders.AUTHORIZATION,
					"Basic " + Base64.getEncoder().encodeToString("admin:admin".getBytes(StandardCharsets.UTF_8))))
			.hasStatus(HttpStatus.UNAUTHORIZED);
	}

	// The API keeps no session: a request after a valid one, without a
	// token, is refused, and no cookie is ever set.
	@Test
	void keepsNoSessionBetweenRequests() {
		MvcTestResult first = request(HttpMethod.GET, "/stock/balances",
				TestIdentityProvider.tokenFor(AccessProfile.ADMIN));

		assertThat(first).hasStatusOk().doesNotContainHeader(HttpHeaders.SET_COOKIE);
		assertThat(first.getRequest().getSession(false)).isNull();
		assertThat(this.mvc.get().uri("/stock/balances")).hasStatus(HttpStatus.UNAUTHORIZED);
	}

	// The health check and the description of the API answer without a token;
	// they show nothing of the data.
	@Test
	void answersTheHealthCheckAndTheDescriptionWithoutAToken() {
		assertThat(this.mvc.get().uri("/actuator/health")).hasStatusOk();
		assertThat(this.mvc.get().uri("/v3/api-docs")).hasStatusOk();
		assertThat(this.mvc.get().uri("/actuator/env")).hasStatus(HttpStatus.UNAUTHORIZED);
	}

	// No origin may call the API from the browser while none is configured:
	// the answer to the preflight gives no Access-Control-Allow-Origin.
	@Test
	void letsNoOtherOriginCallTheApiByDefault() {
		MvcTestResult preflight = this.mvc.options()
			.uri("/stock/balances")
			.header(HttpHeaders.ORIGIN, "https://elsewhere.example")
			.header(HttpHeaders.ACCESS_CONTROL_REQUEST_METHOD, "GET")
			.header(HttpHeaders.ACCESS_CONTROL_REQUEST_HEADERS, "authorization")
			.exchange();

		assertThat(preflight).doesNotContainHeader(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN);
		assertThat(this.mvc.get()
			.uri("/stock/balances")
			.header(HttpHeaders.ORIGIN, "https://elsewhere.example")
			.header(HttpHeaders.AUTHORIZATION, "Bearer " + TestIdentityProvider.tokenFor(AccessProfile.ADMIN)))
			.doesNotContainHeader(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN);
	}

	// The answers say to the browser not to keep them, not to guess their
	// type, and not to show them inside a frame of another site.
	@Test
	void sendsTheProtectiveHeaders() {
		MvcTestResult result = request(HttpMethod.GET, "/stock/balances",
				TestIdentityProvider.tokenFor(AccessProfile.ADMIN));

		assertThat(result).hasStatusOk()
			.hasHeader("X-Content-Type-Options", "nosniff")
			.hasHeader("X-Frame-Options", "DENY")
			.hasHeader(HttpHeaders.CACHE_CONTROL, "no-cache, no-store, max-age=0, must-revalidate");
	}

	private MvcTestResult request(HttpMethod method, String path, String token) {
		var request = this.mvc.method(method).uri(path).header(HttpHeaders.AUTHORIZATION, "Bearer " + token);
		if (method == HttpMethod.POST || method == HttpMethod.PUT) {
			request = request.contentType(MediaType.APPLICATION_JSON).content("{}");
		}
		return request.exchange();
	}

	// The payload of a signed token, with other realm roles, under the same
	// header and signature.
	private static String withRolesChanged(String token, List<String> roles) {
		String[] parts = token.split("\\.");
		Base64.Decoder decoder = Base64.getUrlDecoder();
		String payload = new String(decoder.decode(parts[1]), StandardCharsets.UTF_8);
		String changed = payload.replaceFirst("\"roles\":\\[[^\\]]*\\]",
				"\"roles\":[" + String.join(",", roles.stream().map((role) -> "\"" + role + "\"").toList()) + "]");
		assertThat(changed).isNotEqualTo(payload);
		return parts[0] + "."
				+ Base64.getUrlEncoder().withoutPadding().encodeToString(changed.getBytes(StandardCharsets.UTF_8)) + "."
				+ parts[2];
	}

}
