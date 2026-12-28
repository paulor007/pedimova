package br.com.pedimova.notification.core.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;

import java.io.IOException;
import java.net.InetAddress;
import java.net.ServerSocket;

import br.com.pedimova.notification.PostgresTestConfiguration;
import br.com.pedimova.notification.TestIdentityProvider;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import org.springframework.web.context.WebApplicationContext;

/*
 * The identity provider does not answer: its keys cannot be read. A token then
 * cannot be checked, and the request is refused with 503, never let through,
 * and nothing takes the place of the provider. Without a token the answer is
 * still 401.
 */
@SpringBootTest
@Import(PostgresTestConfiguration.class)
@ExtendWith(OutputCaptureExtension.class)
class KeysUnavailableTests {

	@DynamicPropertySource
	static void keysNobodyServes(DynamicPropertyRegistry registry) {
		registry.add("spring.security.oauth2.resourceserver.jwt.issuer-uri", TestIdentityProvider::issuer);
		registry.add("spring.security.oauth2.resourceserver.jwt.jwk-set-uri",
				() -> "http://127.0.0.1:" + closedPort() + "/realms/pedimova/protocol/openid-connect/certs");
	}

	@Autowired
	private WebApplicationContext context;

	private MockMvcTester mvc;

	@BeforeEach
	void withoutTheDefaultToken() {
		this.mvc = MockMvcTester.from(this.context, (builder) -> builder.apply(springSecurity()).build());
	}

	@Test
	void refusesAValidTokenThatCannotBeChecked(CapturedOutput output) {
		String token = TestIdentityProvider.tokenFor(AccessProfile.ADMIN);

		MvcTestResult result = this.mvc.get()
			.uri("/notifications/orders/1001")
			.header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
			.exchange();

		assertThat(result).hasStatus(HttpStatus.SERVICE_UNAVAILABLE)
			.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON);
		assertThat(result).bodyJson().isLenientlyEqualTo("""
				{
				  "title": "Service Unavailable",
				  "status": 503,
				  "detail": "The access token cannot be checked now; try again in a moment"
				}
				""");
		// The log says what happened, never the token.
		assertThat(output).contains("An access token could not be checked").doesNotContain(token);
	}

	@Test
	void stillRefusesARequestWithoutAToken() {
		assertThat(this.mvc.get().uri("/notifications/orders/1001")).hasStatus(HttpStatus.UNAUTHORIZED);
	}

	@Test
	void stillAnswersTheHealthCheck() {
		assertThat(this.mvc.get().uri("/actuator/health")).hasStatusOk();
	}

	// A port that was free a moment ago: nothing answers there.
	private static int closedPort() {
		try (ServerSocket socket = new ServerSocket(0, 1, InetAddress.getLoopbackAddress())) {
			return socket.getLocalPort();
		}
		catch (IOException ex) {
			throw new IllegalStateException(ex);
		}
	}

}
