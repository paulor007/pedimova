package br.com.pedimova.inventory.infrastructure.masterdata;

import java.net.InetAddress;
import java.net.ServerSocket;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import br.com.pedimova.inventory.PostgresTestConfiguration;
import br.com.pedimova.inventory.domain.exception.StockItemNotFoundException;
import br.com.pedimova.inventory.domain.exception.UseNotRegisteredException;
import br.com.pedimova.inventory.domain.service.ProductUse;
import br.com.pedimova.inventory.infrastructure.masterdata.RecordingService.Answer;
import br.com.pedimova.inventory.infrastructure.masterdata.RecordingService.Received;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.context.annotation.Import;
import org.springframework.security.oauth2.client.OAuth2AuthorizedClientManager;
import org.springframework.security.oauth2.client.OAuth2AuthorizedClientService;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.web.client.RestClient;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatExceptionOfType;

/*
 * The call that registers the use of a product (RN17), over the network, with the
 * identity of this service. Only a 204 is a yes.
 */
@SpringBootTest(properties = "spring.http.clients.read-timeout=500ms")
@Import(PostgresTestConfiguration.class)
@ExtendWith(OutputCaptureExtension.class)
class MasterdataProductUseTests {

	private static final RecordingService masterdata = RecordingService.start();

	private static final RecordingService keycloak = RecordingService.start();

	private final UUID product = UUID.randomUUID();

	@Autowired
	private ProductUse productUse;

	@Autowired
	private OAuth2AuthorizedClientService clients;

	@Autowired
	private OAuth2AuthorizedClientManager serviceTokens;

	@Autowired
	private RestClient.Builder builder;

	@DynamicPropertySource
	static void addresses(DynamicPropertyRegistry registry) {
		registry.add("pedimova.masterdata.address", masterdata::address);
		registry.add("spring.security.oauth2.client.provider.keycloak.token-uri", () -> keycloak.address() + "/token");
	}

	@AfterAll
	static void stop() {
		masterdata.close();
		keycloak.close();
	}

	@BeforeEach
	void withoutAToken() {
		this.clients.removeAuthorizedClient("masterdata", "inventory-service");
		keycloak.answers(token("first-token", 120));
		masterdata.answers(Answer.of(204, Map.of(), ""));
	}

	@Test
	void registersTheUseWithTheIdentityOfTheService() {
		this.productUse.register(this.product);

		assertThat(masterdata.received()).singleElement().satisfies((received) -> {
			assertThat(received.method()).isEqualTo("PUT");
			assertThat(received.address()).isEqualTo("/internal/products/" + this.product + "/use");
			assertThat(received.headers()).containsEntry("Authorization", List.of("Bearer first-token"));
		});
		assertThat(keycloak.received()).singleElement().satisfies((received) -> {
			assertThat(received.body()).isEqualTo("grant_type=client_credentials");
			assertThat(received.headers().getFirst("Authorization")).startsWith("Basic ");
		});
	}

	@Test
	void asksForATokenOnlyWhenItNeedsOne() {
		this.productUse.register(this.product);
		this.productUse.register(this.product);
		assertThat(keycloak.received()).hasSize(1);

		withoutAToken();
		keycloak.answers(token("about-to-expire", 30));
		this.productUse.register(this.product);
		this.productUse.register(this.product);
		assertThat(keycloak.received()).hasSize(2);
	}

	@Test
	void knowsAProductThatNoLongerExists() {
		masterdata.answers(Answer.of(404, Map.of("Content-Type", "application/problem+json"), "{\"status\":404}"));

		assertThatExceptionOfType(StockItemNotFoundException.class)
			.isThrownBy(() -> this.productUse.register(this.product));
	}

	@ParameterizedTest
	@ValueSource(ints = { 200, 202, 302, 400, 403, 409, 500, 503 })
	void takesNoOtherAnswerAsAYes(int status, CapturedOutput output) {
		masterdata.answers(Answer.of(status, Map.of("Location", "/elsewhere"), ""));

		assertThatExceptionOfType(UseNotRegisteredException.class)
			.isThrownBy(() -> this.productUse.register(this.product));

		assertThat(masterdata.received()).hasSize(1);
		assertThat(output).contains("answered " + status).doesNotContain("first-token");
	}

	// Keycloak was made anew and signs with other keys: the token kept here no
	// longer works, and the next try has a new one.
	@Test
	void forgetsATokenThatIsRefused() {
		masterdata.answers(Answer.of(401, Map.of(), ""));
		assertThatExceptionOfType(UseNotRegisteredException.class)
			.isThrownBy(() -> this.productUse.register(this.product));

		keycloak.answers(token("second-token", 120));
		masterdata.answers(Answer.of(204, Map.of(), ""));
		this.productUse.register(this.product);

		assertThat(masterdata.received()).singleElement()
			.extracting(Received::headers)
			.satisfies((headers) -> assertThat(headers.getFirst("Authorization")).isEqualTo("Bearer second-token"));
	}

	@Test
	void doesNotWaitForAServiceThatTakesTooLong() {
		masterdata.answers(new Answer(204, Map.of(), "", Duration.ofSeconds(2)));

		assertThatExceptionOfType(UseNotRegisteredException.class)
			.isThrownBy(() -> this.productUse.register(this.product));
	}

	@Test
	void refusesWhenNobodyAnswers() throws Exception {
		MasterdataProperties nobody;
		try (ServerSocket free = new ServerSocket(0, 1, InetAddress.getLoopbackAddress())) {
			nobody = new MasterdataProperties(java.net.URI.create("http://127.0.0.1:" + free.getLocalPort()));
		}
		ProductUse withNobody = new MasterdataProductUse(this.builder, nobody, this.serviceTokens, this.clients);

		assertThatExceptionOfType(UseNotRegisteredException.class).isThrownBy(() -> withNobody.register(this.product));
	}

	@Test
	void refusesWithoutATokenOfItsOwn(CapturedOutput output) {
		keycloak.answers(Answer.of(401, Map.of("Content-Type", "application/json"),
				"{\"error\":\"unauthorized_client\",\"error_description\":\"Invalid client\"}"));
		assertThatExceptionOfType(UseNotRegisteredException.class)
			.isThrownBy(() -> this.productUse.register(this.product));

		keycloak.answers(new Answer(200, Map.of(), "", Duration.ofSeconds(2)));
		assertThatExceptionOfType(UseNotRegisteredException.class)
			.isThrownBy(() -> this.productUse.register(this.product));

		assertThat(masterdata.received()).isEmpty();
		assertThat(output).contains("The use of a product was not registered");
	}

	private static Answer token(String value, int seconds) {
		return Answer.of(200, Map.of("Content-Type", "application/json"),
				"{\"access_token\":\"%s\",\"token_type\":\"Bearer\",\"expires_in\":%d}".formatted(value, seconds));
	}

}
