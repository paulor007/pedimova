package br.com.pedimova.inventory.api.openapi;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;

import br.com.pedimova.inventory.PostgresTestConfiguration;
import br.com.pedimova.inventory.SecurityTestConfiguration;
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
	static final Path CONTRACT = Path.of("../../contracts/inventory-service.openapi.json");

	@Autowired
	private MockMvcTester mvc;

	@Test
	void describesEveryAnswerWithItsType() {
		assertThat(apiDocs()).doesNotContain("*/*");
		assertThat(this.mvc.get().uri("/v3/api-docs")).bodyJson()
			.extractingPath("$.paths['/stock/balances'].get.responses['200'].content")
			.asMap()
			.containsOnlyKeys("application/json");
		assertThat(this.mvc.get().uri("/v3/api-docs")).bodyJson()
			.extractingPath("$.paths['/stock/balances/{productId}'].get.responses['404'].content")
			.asMap()
			.containsOnlyKeys("application/problem+json");
	}

	// Every route answers 401 without a valid token, 403 to the profiles the
	// matrix does not allow, and 503 when the token cannot be checked.
	@Test
	void describesTheErrorsOfEachRoute() {
		assertThat(responsesOf("/stock/balances", "get")).containsOnlyKeys("200", "400", "401", "403", "503");
		assertThat(responsesOf("/stock/movements", "get")).containsOnlyKeys("200", "400", "401", "403", "503");
		assertThat(responsesOf("/stock/adjustments", "post")).containsOnlyKeys("201", "400", "401", "403", "404", "409",
				"422", "503");
		assertThat(responsesOf("/stock/balances/{productId}", "get")).containsOnlyKeys("200", "400", "401", "403",
				"404", "503");
	}

	// The 403 of each route names the profiles that may call it, from the same
	// rules the service enforces.
	@Test
	void describesWhoMayCallEachRoute() {
		assertThat(forbiddenOf("/stock/balances", "get"))
			.endsWith("only ADMIN, ATTENDANT, STOCK_CLERK, FINANCE may call it");
		assertThat(forbiddenOf("/stock/adjustments", "post")).endsWith("only ADMIN, STOCK_CLERK may call it");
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

	@Test
	void describesTheKeyOfAnAdjustmentAsRequired() {
		assertThat(this.mvc.get().uri("/v3/api-docs")).bodyJson()
			.extractingPath("$.paths['/stock/adjustments'].post.parameters[?(@.name == 'Idempotency-Key')].required")
			.asArray()
			.containsExactly(true);
	}

	// The limits of each field are those the API checks.
	@Test
	void describesTheLimitsOfAnAdjustment() {
		assertThat(this.mvc.get().uri("/v3/api-docs")).bodyJson()
			.extractingPath("$.components.schemas.AdjustmentInput.properties.quantity")
			.asMap()
			.containsEntry("minimum", 1)
			.containsEntry("maximum", 1_000_000);
		assertThat(this.mvc.get().uri("/v3/api-docs")).bodyJson()
			.extractingPath("$.components.schemas.AdjustmentInput.properties.reason")
			.asMap()
			.containsEntry("maxLength", 200)
			.containsEntry("minLength", 1);
		assertThat(this.mvc.get().uri("/v3/api-docs")).bodyJson()
			.extractingPath("$.components.schemas.AdjustmentInput.required")
			.asArray()
			.containsExactlyInAnyOrder("productId", "type", "direction", "quantity", "reason");
	}

	// Every field of an answer is always there, so the generated types make
	// none of them optional.
	@Test
	void describesEveryFieldOfAnAnswerAsPresent() {
		assertThat(this.mvc.get().uri("/v3/api-docs")).bodyJson()
			.extractingPath("$.components.schemas.BalanceModel.required")
			.asArray()
			.containsExactlyInAnyOrder("productId", "sku", "name", "active", "physical", "reserved", "available",
					"minimum", "alert");
		assertThat(this.mvc.get().uri("/v3/api-docs")).bodyJson()
			.extractingPath("$.components.schemas.PageModelBalanceModel.required")
			.asArray()
			.containsExactlyInAnyOrder("items", "page", "pageCount", "first", "last", "total");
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
			.as("contracts/inventory-service.openapi.json is out of date: run "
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
