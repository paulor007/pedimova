package br.com.pedimova.inventory.core.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;

import br.com.pedimova.inventory.PostgresTestConfiguration;
import br.com.pedimova.inventory.SecurityTestConfiguration;
import br.com.pedimova.inventory.TestIdentityProvider;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import org.springframework.web.context.WebApplicationContext;

/*
 * A build of the screens served from another origin, named in
 * pedimova.security.allowed-origins: that origin may call the API from the
 * browser, any other may not, and the token is still required.
 */
@SpringBootTest(properties = "pedimova.security.allowed-origins=https://app.pedimova.test")
@Import({ PostgresTestConfiguration.class, SecurityTestConfiguration.class })
class AllowedOriginTests {

	private static final String ALLOWED = "https://app.pedimova.test";

	@Autowired
	private WebApplicationContext context;

	private MockMvcTester mvc;

	@BeforeEach
	void withoutTheDefaultToken() {
		this.mvc = MockMvcTester.from(this.context, (builder) -> builder.apply(springSecurity()).build());
	}

	@Test
	void answersThePreflightOfTheAllowedOrigin() {
		MvcTestResult preflight = preflight(ALLOWED, "GET");

		assertThat(preflight).hasStatusOk()
			.hasHeader(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN, ALLOWED)
			.doesNotContainHeader(HttpHeaders.ACCESS_CONTROL_ALLOW_CREDENTIALS);
		assertThat(preflight.getResponse().getHeader(HttpHeaders.ACCESS_CONTROL_ALLOW_HEADERS))
			.containsIgnoringCase("authorization");
	}

	// The browser only sends the key of an adjustment if the preflight lets it
	// through.
	@Test
	void allowsTheHeadersOfAnAdjustment() {
		assertThat(preflight(ALLOWED, "POST").getResponse().getHeader(HttpHeaders.ACCESS_CONTROL_ALLOW_HEADERS))
			.containsIgnoringCase("content-type")
			.containsIgnoringCase("idempotency-key");
	}

	@Test
	void refusesThePreflightOfAMethodTheApiDoesNotHave() {
		assertThat(preflight(ALLOWED, "DELETE")).hasStatus(HttpStatus.FORBIDDEN);
	}

	@Test
	void refusesThePreflightOfAnotherOrigin() {
		assertThat(preflight("https://app.pedimova.test.elsewhere.example", "GET")).hasStatus(HttpStatus.FORBIDDEN)
			.doesNotContainHeader(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN);
		assertThat(preflight("http://app.pedimova.test", "GET")).hasStatus(HttpStatus.FORBIDDEN);
	}

	@Test
	void stillAsksTheAllowedOriginForAToken() {
		assertThat(this.mvc.get().uri("/stock/balances").header(HttpHeaders.ORIGIN, ALLOWED))
			.hasStatus(HttpStatus.UNAUTHORIZED);
		assertThat(this.mvc.get()
			.uri("/stock/balances")
			.header(HttpHeaders.ORIGIN, ALLOWED)
			.header(HttpHeaders.AUTHORIZATION, "Bearer " + TestIdentityProvider.tokenFor(AccessProfile.FINANCE)))
			.hasStatusOk()
			.hasHeader(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN, ALLOWED);
	}

	private MvcTestResult preflight(String origin, String method) {
		return this.mvc.options()
			.uri("/stock/balances/{id}", "00000000-0000-0000-0000-000000000000")
			.header(HttpHeaders.ORIGIN, origin)
			.header(HttpHeaders.ACCESS_CONTROL_REQUEST_METHOD, method)
			.header(HttpHeaders.ACCESS_CONTROL_REQUEST_HEADERS, "authorization,content-type,idempotency-key")
			.exchange();
	}

}
