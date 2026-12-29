package br.com.pedimova.order.infrastructure.masterdata;

import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.URI;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import br.com.pedimova.order.PostgresTestConfiguration;
import br.com.pedimova.order.domain.exception.CustomerUnavailableException;
import br.com.pedimova.order.domain.exception.ProductsUnavailableException;
import br.com.pedimova.order.domain.exception.RecordsNotTakenException;
import br.com.pedimova.order.domain.model.OrderRecords;
import br.com.pedimova.order.domain.service.Masterdata;
import br.com.pedimova.order.infrastructure.masterdata.RecordingService.Answer;
import br.com.pedimova.order.infrastructure.masterdata.RecordingService.Received;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import tools.jackson.databind.json.JsonMapper;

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
 * The call that confirms the customer and the products of an order (RN17), over the
 * network, with the identity of this service: what it sends, which answers it takes,
 * when it insists and when it stops. Each test has a circuit of its own.
 */
@SpringBootTest(properties = "spring.http.clients.read-timeout=400ms")
@Import(PostgresTestConfiguration.class)
@ExtendWith(OutputCaptureExtension.class)
class HttpMasterdataTests {

	private static final RecordingService service = RecordingService.start();

	private static final RecordingService keycloak = RecordingService.start();

	private static final Answer BUSY = Answer.of(503, Map.of(), "");

	private static final Answer SLOW = new Answer(200, Map.of(), "", Duration.ofSeconds(1));

	private final UUID customer = UUID.randomUUID();

	private final UUID bottle = UUID.randomUUID();

	private final UUID notebook = UUID.randomUUID();

	@Autowired
	private OAuth2AuthorizedClientService clients;

	@Autowired
	private OAuth2AuthorizedClientManager serviceTokens;

	@Autowired
	private RestClient.Builder builder;

	@Autowired
	private JsonMapper jsonMapper;

	private Masterdata masterdata;

	@DynamicPropertySource
	static void addresses(DynamicPropertyRegistry registry) {
		registry.add("spring.security.oauth2.client.provider.keycloak.token-uri", () -> keycloak.address() + "/token");
	}

	@AfterAll
	static void stop() {
		service.close();
		keycloak.close();
	}

	@BeforeEach
	void setUp() {
		this.clients.removeAuthorizedClient("masterdata", "order-service");
		keycloak.answers(token("first-token", 120));
		this.masterdata = calling(service.address());
	}

	@Test
	void bringsTheRecordsWithTheIdentityOfTheService() {
		service.answers(records());

		OrderRecords records = this.masterdata.take(this.customer, Set.of(this.bottle, this.notebook));

		assertThat(records.customer().name()).isEqualTo("Maria da Silva");
		assertThat(records.customer().email()).isEqualTo("maria@example.com");
		assertThat(records.products()).containsOnlyKeys(this.bottle, this.notebook);
		assertThat(records.products().get(this.notebook).priceCents()).isEqualTo(2590);
		assertThat(service.received()).singleElement().satisfies((received) -> {
			assertThat(received.method()).isEqualTo("POST");
			assertThat(received.address()).isEqualTo("/internal/order-records");
			assertThat(received.headers()).containsEntry("Authorization", List.of("Bearer first-token"));
			assertThat(received.body()).contains(this.customer.toString(), this.bottle.toString(),
					this.notebook.toString());
		});
		assertThat(keycloak.received()).singleElement()
			.extracting(Received::body)
			.isEqualTo("grant_type=client_credentials");
	}

	// Marking twice is the same as once, so a moment of trouble passes unnoticed.
	@Test
	void insistsOnACallWithoutAnAnswer() {
		service.answers(BUSY, SLOW, records());

		assertThat(take().products()).hasSize(2);
		assertThat(service.received()).hasSize(3);
	}

	@ParameterizedTest
	@ValueSource(ints = { 500, 502, 503, 504 })
	void givesUpAfterTheThirdCall(int status, CapturedOutput output) {
		service.answers(Answer.of(status, Map.of(), ""));

		assertNotTaken();

		assertThat(service.received()).hasSize(3);
		assertThat(output).contains("answered " + status).doesNotContain("first-token");
	}

	// With the circuit open, whoever is waiting hears at once, and the other service
	// is left alone.
	@Test
	void stopsCallingAServiceThatDoesNotAnswer(CapturedOutput output) {
		service.answers(BUSY);
		assertNotTaken();
		assertNotTaken();
		assertThat(service.received()).hasSize(5);

		long start = System.nanoTime();
		assertNotTaken();
		assertThat(Duration.ofNanos(System.nanoTime() - start)).isLessThan(Duration.ofMillis(150));
		assertThat(service.received()).hasSize(5);
		assertThat(output).contains("The circuit of the masterdata service: State transition from CLOSED to OPEN");
	}

	// A refusal is an answer: it is not asked for again, and does not open the circuit.
	@Test
	void knowsWhatTheOrderCannotUse() {
		service.answers(refusal(false, "\"" + this.bottle + "\""));
		for (int i = 0; i < 6; i++) {
			assertThatExceptionOfType(CustomerUnavailableException.class).isThrownBy(this::take);
		}
		assertThat(service.received()).hasSize(6);

		service.answers(refusal(true, "\"" + this.bottle + "\""));
		assertThatExceptionOfType(ProductsUnavailableException.class).isThrownBy(this::take)
			.satisfies((ex) -> assertThat(ex.getProductIds()).containsExactly(this.bottle));
	}

	@ParameterizedTest
	@ValueSource(ints = { 201, 204, 302, 400, 403, 404, 409 })
	void takesNoOtherAnswerAsAYes(int status, CapturedOutput output) {
		service.answers(Answer.of(status, Map.of("Location", "/elsewhere"), ""));

		assertNotTaken();

		assertThat(service.received()).hasSize(1);
		assertThat(output).contains("refused to confirm the records of an order: " + status);
	}

	// Another customer, a product missing, a field missing, or not even JSON: nothing
	// of it gets into an order, and the log does not repeat it.
	@Test
	void takesNoAnswerThatIsNotAboutTheOrder(CapturedOutput output) {
		String good = records().body();
		for (String body : List.of(good.replace(this.customer.toString(), UUID.randomUUID().toString()),
				good.replace(this.bottle.toString(), UUID.randomUUID().toString()),
				good.replace("\"priceCents\":2590", "\"price\":2590"), good.replace("\"email\"", "\"mail\""),
				"{\"customer\":null,\"products\":[]}", "null", "<html>Maria da Silva</html>", "")) {
			service.answers(json(200, body));
			assertNotTaken();
			assertThat(service.received()).hasSize(1);
		}
		service.answers(json(422, "{\"type\":\"about:blank\",\"status\":422}"));
		assertNotTaken();
		assertThat(output).doesNotContain("Maria").doesNotContain("maria@example.com");
	}

	// Keycloak was made anew and signs with other keys: the token kept here no longer
	// works, and the next call already has a new one.
	@Test
	void takesANewTokenWhenItsOwnIsRefused() {
		keycloak.answers(token("first-token", 120), token("second-token", 120));
		service.answers(Answer.of(401, Map.of(), ""), records());

		take();

		assertThat(service.received()).extracting((received) -> received.headers().getFirst("Authorization"))
			.containsExactly("Bearer first-token", "Bearer second-token");
	}

	@Test
	void doesNotCallWithoutATokenOfItsOwn() {
		service.answers(records());
		keycloak.answers(Answer.of(401, Map.of("Content-Type", "application/json"),
				"{\"error\":\"unauthorized_client\",\"error_description\":\"Invalid client\"}"));

		assertNotTaken();

		assertThat(service.received()).isEmpty();
	}

	// The three calls at their slowest, and the pauses between them, with the limits of
	// this test: in the service the same sum stays under the 10 seconds of the gateway.
	@Test
	void answersInTimeEvenWhenNobodyDoes() throws Exception {
		service.answers(SLOW);
		long start = System.nanoTime();
		assertNotTaken();
		assertThat(Duration.ofNanos(System.nanoTime() - start)).isLessThan(Duration.ofMillis(3 * 400 + 600 + 700));

		int nobody;
		try (ServerSocket free = new ServerSocket(0, 1, InetAddress.getLoopbackAddress())) {
			nobody = free.getLocalPort();
		}
		this.masterdata = calling("http://127.0.0.1:" + nobody);
		assertNotTaken();
	}

	private Masterdata calling(String address) {
		return new HttpMasterdata(this.builder.clone(), new MasterdataProperties(URI.create(address)),
				new MasterdataCalls(), this.serviceTokens, this.clients, this.jsonMapper);
	}

	private OrderRecords take() {
		return this.masterdata.take(this.customer, Set.of(this.bottle, this.notebook));
	}

	private void assertNotTaken() {
		assertThatExceptionOfType(RecordsNotTakenException.class).isThrownBy(this::take);
	}

	private Answer records() {
		return json(200, """
				{"customer":{"id":"%s","name":"Maria da Silva","email":"maria@example.com"},"products":[\
				{"id":"%s","sku":"COZ-001","name":"Garrafa térmica 1 L","priceCents":8990},\
				{"id":"%s","sku":"ESC-010","name":"Caderno","priceCents":2590}]}""".formatted(this.customer,
				this.bottle, this.notebook));
	}

	private static Answer refusal(boolean customerAvailable, String products) {
		return json(422, """
				{"type":"urn:pedimova:problem:records-unavailable","status":422,"customerAvailable":%s,\
				"unavailableProducts":[%s]}""".formatted(customerAvailable, products));
	}

	private static Answer json(int status, String body) {
		return Answer.of(status, Map.of("Content-Type", "application/json"), body);
	}

	private static Answer token(String value, int seconds) {
		return json(200,
				"{\"access_token\":\"%s\",\"token_type\":\"Bearer\",\"expires_in\":%d}".formatted(value, seconds));
	}

}
