package br.com.pedimova.gateway;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpRequest.BodyPublishers;
import java.net.http.HttpResponse;
import java.net.http.HttpResponse.BodyHandlers;
import java.time.Duration;
import java.time.Instant;
import java.util.Date;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;

import br.com.pedimova.gateway.RecordingService.Answer;
import com.nimbusds.jwt.JWTClaimsSet;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.params.provider.ValueSource;

import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Who gets past the gateway: only a call with a valid access token. The others are
 * answered here, and the service never hears of them.
 */
@SpringBootTest(webEnvironment = WebEnvironment.RANDOM_PORT)
@ExtendWith(OutputCaptureExtension.class)
class AccessTokenTests {

	private static final String REFUSAL = "Send a valid access token of the Pedimova identity provider in the Authorization header";

	private static final RecordingService masterdata = RecordingService.start();

	private final HttpClient client = HttpClient.newHttpClient();

	@LocalServerPort
	private int port;

	@DynamicPropertySource
	static void platform(DynamicPropertyRegistry registry) {
		registry.add("pedimova.services.masterdata", masterdata::address);
		TestIdentityProvider.register(registry);
	}

	@AfterAll
	static void stop() {
		masterdata.close();
	}

	@BeforeEach
	void answersOk() {
		masterdata.answers(Answer.of(200, Map.of("Content-Type", "application/json"), "{}"));
	}

	@Test
	void passesTheTokenOnAsItCame() throws Exception {
		String token = TestIdentityProvider.tokenFor("ADMIN");

		assertThat(send(request("/api/products").header("Authorization", "Bearer " + token)).statusCode())
			.isEqualTo(200);

		assertThat(masterdata.received()).singleElement()
			.satisfies((received) -> assertThat(received.headers().get("Authorization"))
				.isEqualTo(List.of("Bearer " + token)));
	}

	// What a profile may do is a rule of the service: the gateway asks it even
	// for an account with no profile, and gives its refusal back untouched.
	@Test
	void leavesTheProfileToTheService() throws Exception {
		String refusal = "{\"detail\":\"The profiles of this account do not allow this request\",\"status\":403}";
		masterdata.answers(Answer.of(403, Map.of("Content-Type", "application/problem+json", "WWW-Authenticate",
				"Bearer error=\"insufficient_scope\""), refusal));

		HttpResponse<String> answer = send(
				request("/api/customers").header("Authorization", "Bearer " + TestIdentityProvider.tokenFor()));

		assertThat(answer.statusCode()).isEqualTo(403);
		assertThat(answer.body()).isEqualTo(refusal);
		assertThat(answer.headers().allValues("WWW-Authenticate"))
			.containsExactly("Bearer error=\"insufficient_scope\"");
	}

	@ParameterizedTest
	@ValueSource(strings = { "/api/products", "/api/customers?search=52998224725", "/api/orders",
			"/api/actuator/health", "/actuator/env", "/products", "/logout" })
	void refusesACallWithoutAToken(String path) throws Exception {
		HttpResponse<String> answer = send(request(path));

		refused(answer, "Bearer");
		assertThat(answer.body()).doesNotContain("52998224725");
	}

	@Test
	void refusesAChangeWithoutAToken() throws Exception {
		refused(send(request("/api/products").POST(BodyPublishers.ofString("{}"))), "Bearer");
		refused(send(request("/api/customers/1").DELETE()), "Bearer");
	}

	static Stream<Arguments> invalidTokens() {
		Instant now = Instant.now();
		return Stream.of(Arguments.of("not a token", "abc.def"),
				Arguments.of("signed with another key", TestIdentityProvider.signWithAnotherKey(claims().build())),
				Arguments.of("unsigned", TestIdentityProvider.unsigned(claims().build())),
				Arguments.of("signed with HMAC over the public key",
						TestIdentityProvider.signWithHmacOverThePublicKey(claims().build())),
				Arguments.of("from another realm of the same server",
						TestIdentityProvider.sign(claims()
							.issuer(TestIdentityProvider.ISSUER.replace("/realms/pedimova", "/realms/master"))
							.build())),
				Arguments.of("for no service of the platform",
						TestIdentityProvider.sign(claims().audience("account").build())),
				Arguments.of("without an audience",
						TestIdentityProvider.sign(claims().audience((String) null).build())),
				Arguments.of("without an expiry", TestIdentityProvider.sign(claims().expirationTime(null).build())),
				Arguments.of("expired beyond the tolerance", TestIdentityProvider.sign(expiredFor(20).build())),
				Arguments.of("not valid yet, beyond the tolerance", TestIdentityProvider
					.sign(claims().notBeforeTime(Date.from(now.plus(Duration.ofMinutes(1)))).build())));
	}

	@ParameterizedTest(name = "{0}")
	@MethodSource("invalidTokens")
	void refusesATokenThatFailsItsChecks(String description, String token, CapturedOutput output) throws Exception {
		HttpResponse<String> answer = send(request("/api/products").header("Authorization", "Bearer " + token));

		refused(answer, "Bearer error=\"invalid_token\"");
		assertThat(answer.body()).doesNotContain(token);
		assertThat(output).doesNotContain(token);
	}

	// The clocks of two machines are never exactly equal.
	@Test
	void toleratesASmallDifferenceBetweenClocks() throws Exception {
		String token = TestIdentityProvider.sign(expiredFor(8).build());

		assertThat(send(request("/api/products").header("Authorization", "Bearer " + token)).statusCode())
			.isEqualTo(200);
	}

	// In the address it would end up in logs; in a cookie, another site could
	// send it.
	@Test
	void takesTheTokenOnlyFromTheAuthorizationHeader() throws Exception {
		String token = TestIdentityProvider.tokenFor("ADMIN");

		refused(send(request("/api/products?access_token=" + token)), "Bearer");
		refused(send(request("/api/products").header("Cookie", "access_token=" + token)), "Bearer");
		refused(send(request("/api/products").header("Content-Type", "application/x-www-form-urlencoded")
			.POST(BodyPublishers.ofString("access_token=" + token))), "Bearer");
	}

	@Test
	void keepsNoSession() throws Exception {
		HttpResponse<String> answer = send(
				request("/api/products").header("Authorization", "Bearer " + TestIdentityProvider.tokenFor("ADMIN")));

		assertThat(answer.headers().firstValue("Set-Cookie")).isEmpty();
	}

	// The gateway protects its own answers and the service protects its own:
	// a header that came twice could mean something else to a browser.
	@Test
	void sendsEachProtectiveHeaderOnce() throws Exception {
		Map<String, String> ofTheService = Map.of("Content-Type", "application/json", "Cache-Control",
				"no-cache, no-store, max-age=0, must-revalidate", "Pragma", "no-cache", "Expires", "0",
				"X-Content-Type-Options", "nosniff", "X-Frame-Options", "DENY", "X-XSS-Protection", "0");
		masterdata.answers(Answer.of(200, ofTheService, "{}"));

		HttpResponse<String> passed = send(
				request("/api/products").header("Authorization", "Bearer " + TestIdentityProvider.tokenFor("ADMIN")));
		HttpResponse<String> refused = send(request("/api/products"));

		assertThat(passed.statusCode()).isEqualTo(200);
		assertThat(refused.statusCode()).isEqualTo(401);
		ofTheService.forEach((name, value) -> {
			assertThat(passed.headers().allValues(name)).as(name).containsExactly(value);
			assertThat(refused.headers().allValues(name)).as(name).hasSize(1);
		});
	}

	// The screens reach the API through their own address. A page of another
	// origin gets no permission from the gateway, and the browser stops it.
	@Test
	void letsNoOtherOriginCallTheApi() throws Exception {
		HttpResponse<String> question = send(request("/api/products").header("Origin", "https://elsewhere.example")
			.header("Access-Control-Request-Method", "GET")
			.method("OPTIONS", BodyPublishers.noBody()));

		refused(question, "Bearer");
		assertThat(question.headers().firstValue("Access-Control-Allow-Origin")).isEmpty();
	}

	private void refused(HttpResponse<String> answer, String challenge) {
		assertThat(answer.statusCode()).isEqualTo(401);
		assertThat(answer.headers().firstValue("Content-Type")).contains("application/problem+json");
		assertThat(answer.headers().allValues("WWW-Authenticate")).containsExactly(challenge);
		assertThat(answer.body()).contains(REFUSAL).contains("\"status\":401");
		assertThat(masterdata.received()).isEmpty();
	}

	// As Keycloak would have made it two minutes before it expired.
	private static JWTClaimsSet.Builder expiredFor(long seconds) {
		Instant expiry = Instant.now().minusSeconds(seconds);
		return claims().issueTime(Date.from(expiry.minus(Duration.ofMinutes(2)))).expirationTime(Date.from(expiry));
	}

	private static JWTClaimsSet.Builder claims() {
		return TestIdentityProvider.claimsFor("ADMIN");
	}

	private HttpRequest.Builder request(String path) {
		return HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + this.port + path));
	}

	private HttpResponse<String> send(HttpRequest.Builder request) throws Exception {
		return this.client.send(request.build(), BodyHandlers.ofString());
	}

}
