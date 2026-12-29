package br.com.pedimova.payment.api.openapi;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;

import br.com.pedimova.payment.PostgresTestConfiguration;
import br.com.pedimova.payment.SecurityTestConfiguration;
import org.junit.jupiter.api.Test;
import tools.jackson.core.util.DefaultIndenter;
import tools.jackson.core.util.DefaultPrettyPrinter;
import tools.jackson.databind.SerializationFeature;
import tools.jackson.databind.json.JsonMapper;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.assertj.MockMvcTester;

/*
 * The description of the API, as the frontend reads it to generate its
 * types: the type of each answer and the errors of each route.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({ PostgresTestConfiguration.class, SecurityTestConfiguration.class })
class ApiDocumentationTests {

	// The contract the frontend generates its types from, at the root of the
	// repository. Rewrite it with -Dopenapi.contract.update=true.
	static final Path CONTRACT = Path.of("../../contracts/payment-service.openapi.json");

	@Autowired
	private MockMvcTester mvc;

	@Test
	void describesEveryAnswerWithItsType() {
		assertThat(apiDocs()).doesNotContain("*/*");
		assertThat(this.mvc.get().uri("/v3/api-docs")).bodyJson()
			.extractingPath("$.paths['/payments'].get.responses['200'].content")
			.asMap()
			.containsOnlyKeys("application/json");
		assertThat(this.mvc.get().uri("/v3/api-docs")).bodyJson()
			.extractingPath("$.paths['/payments/{id}'].get.responses['404'].content")
			.asMap()
			.containsOnlyKeys("application/problem+json");
	}

	// Every route answers 401 without a valid token, 403 to the profiles the
	// matrix does not allow, and 503 when the token cannot be checked.
	@Test
	void describesTheErrorsOfEachRoute() {
		assertThat(responsesOf("/payments", "get")).containsOnlyKeys("200", "400", "401", "403", "503");
		assertThat(responsesOf("/payments/{id}", "get")).containsOnlyKeys("200", "400", "401", "403", "404", "503");
		assertThat(responsesOf("/payments/{id}/simulated-payment", "post")).containsOnlyKeys("202", "400", "401", "403",
				"404", "409", "503");
	}

	// The 403 of each route names the profiles that may call it, from the same
	// rules the service enforces.
	@Test
	void describesWhoMayCallEachRoute() {
		assertThat(forbiddenOf("/payments", "get")).endsWith("only ADMIN, ATTENDANT, FINANCE may call it");
		assertThat(forbiddenOf("/payments/{id}/simulated-payment", "post"))
			.startsWith("Only ADMIN may call this route");
	}

	// The whole API asks for a bearer token, and says which.
	@Test
	void describesTheAccessToken() {
		assertThat(this.mvc.get().uri("/v3/api-docs")).bodyJson()
			.extractingPath("$.components.securitySchemes.keycloak")
			.asMap()
			.containsEntry("type", "http")
			.containsEntry("scheme", "bearer")
			.containsEntry("bearerFormat", "JWT");
		assertThat(this.mvc.get().uri("/v3/api-docs")).bodyJson()
			.extractingPath("$.security[0]")
			.asMap()
			.containsOnlyKeys("keycloak");
	}

	@Test
	void describesTheProblemWithItsFields() {
		assertThat(this.mvc.get().uri("/v3/api-docs")).bodyJson()
			.extractingPath("$.components.schemas.Problem.properties")
			.asMap()
			.containsOnlyKeys("type", "title", "status", "detail", "instance", "errors");
		assertThat(this.mvc.get().uri("/v3/api-docs")).bodyJson()
			.extractingPath("$.components.schemas.FieldProblem.required")
			.asArray()
			.containsExactlyInAnyOrder("pointer", "code", "detail");
	}

	// Every field of an answer is always there, so the generated types make none
	// of them optional; one that may have nothing in it says so.
	@Test
	void describesEveryFieldOfAnAnswerAsPresent() {
		assertThat(this.mvc.get().uri("/v3/api-docs")).bodyJson()
			.extractingPath("$.components.schemas.PaymentSummaryModel.required")
			.asArray()
			.containsExactlyInAnyOrder("id", "shortId", "orderNumber", "method", "amountCents", "status", "expiresAt",
					"createdAt", "updatedAt", "labSession");
		assertThat(this.mvc.get().uri("/v3/api-docs")).bodyJson()
			.extractingPath("$.components.schemas.PaymentSummaryModel.properties.expiresAt.type")
			.asArray()
			.containsExactlyInAnyOrder("string", "null");
		assertThat(this.mvc.get().uri("/v3/api-docs")).bodyJson()
			.extractingPath("$.components.schemas.PaymentModel.properties.declineReason.type")
			.asArray()
			.containsExactlyInAnyOrder("string", "null");
		assertThat(this.mvc.get().uri("/v3/api-docs")).bodyJson()
			.extractingPath("$.components.schemas.PaymentModel.properties.charge.anyOf[*].type")
			.asArray()
			.contains("null");
	}

	// What only the two services say to each other is not for the screens.
	@Test
	void leavesTheConfirmationsOfTheProviderOut() {
		assertThat(apiDocs()).doesNotContain("webhook");
	}

	// The frontend generates its types from the file in contracts/, so the
	// file has to be the description of this code. Sorted keys keep a change
	// in the code a small change in the file.
	@Test
	void keepsTheContractOfTheFrontendEqualToTheCode() throws IOException {
		String current = ContractFile.format(apiDocs());
		if (Boolean.getBoolean("openapi.contract.update")) {
			Files.writeString(CONTRACT, current, StandardCharsets.UTF_8);
		}
		assertThat(Files.readString(CONTRACT, StandardCharsets.UTF_8).replace("\r\n", "\n"))
			.as("contracts/payment-service.openapi.json is out of date: run "
					+ "./mvnw test -Dtest=ApiDocumentationTests -Dopenapi.contract.update=true, "
					+ "then npm run api:types in frontend")
			.isEqualTo(current);
	}

	private String apiDocs() {
		try {
			return this.mvc.get()
				.uri("/v3/api-docs")
				.exchange()
				.getResponse()
				.getContentAsString(StandardCharsets.UTF_8);
		}
		catch (IOException ex) {
			throw new IllegalStateException(ex);
		}
	}

	private Map<String, Object> schema(String name, String path) {
		return JsonPaths.read(apiDocs(), "$.components.schemas." + name + "." + path);
	}

	private String forbiddenOf(String path, String method) {
		return JsonPaths.read(apiDocs(), "$.paths['" + path + "']." + method + ".responses['403'].description");
	}

	private Map<String, Object> responsesOf(String path, String method) {
		return JsonPaths.read(apiDocs(), "$.paths['" + path + "']." + method + ".responses");
	}

	/** The description as it goes to the file: sorted, indented, without the server. */
	static final class ContractFile {

		private static final JsonMapper MAPPER = JsonMapper.builder()
			.enable(SerializationFeature.ORDER_MAP_ENTRIES_BY_KEYS)
			.build();

		// Two spaces and a line feed on every system: Jackson would end the
		// lines with \r\n on Windows, and the file would change with the machine.
		private static final DefaultIndenter LINES = new DefaultIndenter("  ", "\n");

		private ContractFile() {
		}

		// The server is the address of the request, which changes with the
		// machine; the frontend chooses its own address.
		@SuppressWarnings("unchecked")
		static String format(String apiDocs) {
			Map<String, Object> description = MAPPER.readValue(apiDocs, Map.class);
			description.remove("servers");
			DefaultPrettyPrinter printer = new DefaultPrettyPrinter().withObjectIndenter(LINES)
				.withArrayIndenter(LINES);
			return MAPPER.writer().with(printer).writeValueAsString(description) + "\n";
		}

	}

	static final class JsonPaths {

		private JsonPaths() {
		}

		static <T> T read(String json, String path) {
			return com.jayway.jsonpath.JsonPath.read(json, path);
		}

	}

}
