package br.com.pedimova.masterdata.api.openapi;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;

import br.com.pedimova.masterdata.PostgresTestConfiguration;
import br.com.pedimova.masterdata.SecurityTestConfiguration;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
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
 * types: the type of each answer, the errors of each route, the headers of
 * the versions and the rule of the documents.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({ PostgresTestConfiguration.class, SecurityTestConfiguration.class })
class ApiDocumentationTests {

	// The contract the frontend generates its types from, at the root of the
	// repository. Rewrite it with -Dopenapi.contract.update=true.
	static final Path CONTRACT = Path.of("../../contracts/masterdata-service.openapi.json");

	@Autowired
	private MockMvcTester mvc;

	@Test
	void describesEveryAnswerWithItsType() {
		assertThat(apiDocs()).doesNotContain("*/*");
		assertThat(this.mvc.get().uri("/v3/api-docs")).bodyJson()
			.extractingPath("$.paths['/products/{id}'].get.responses['200'].content")
			.asMap()
			.containsOnlyKeys("application/json");
		assertThat(this.mvc.get().uri("/v3/api-docs")).bodyJson()
			.extractingPath("$.paths['/customers'].post.responses['409'].content")
			.asMap()
			.containsOnlyKeys("application/problem+json");
	}

	// Every route answers 401 without a valid token, 403 to the profiles the
	// matrix does not allow, and 503 when the token cannot be checked.
	@Test
	void describesTheErrorsOfEachRoute() {
		assertThat(responsesOf("/products", "get")).containsOnlyKeys("200", "400", "401", "403", "503");
		assertThat(responsesOf("/products", "post")).containsOnlyKeys("201", "400", "401", "403", "409", "503");
		assertThat(responsesOf("/products/{id}", "get")).containsOnlyKeys("200", "304", "400", "401", "403", "404",
				"503");
		assertThat(responsesOf("/products/{id}", "put")).containsOnlyKeys("200", "400", "401", "403", "404", "409",
				"412", "428", "503");
		assertThat(responsesOf("/products/{id}", "delete")).containsOnlyKeys("204", "400", "401", "403", "404", "409",
				"412", "422", "428", "503");
		assertThat(responsesOf("/products/{id}/active", "put")).containsOnlyKeys("204", "400", "401", "403", "404",
				"503");
		assertThat(responsesOf("/products/{id}/active", "delete")).containsOnlyKeys("204", "400", "401", "403", "404",
				"503");
		assertThat(responsesOf("/customers", "get")).containsOnlyKeys("200", "400", "401", "403", "503");
		assertThat(responsesOf("/customers", "post")).containsOnlyKeys("201", "400", "401", "403", "409", "503");
		assertThat(responsesOf("/customers/{id}", "get")).containsOnlyKeys("200", "304", "400", "401", "403", "404",
				"503");
		assertThat(responsesOf("/customers/{id}", "put")).containsOnlyKeys("200", "400", "401", "403", "404", "409",
				"412", "428", "503");
		assertThat(responsesOf("/customers/{id}", "delete")).containsOnlyKeys("204", "400", "401", "403", "404", "409",
				"412", "422", "428", "503");
		assertThat(responsesOf("/customers/{id}/active", "put")).containsOnlyKeys("204", "400", "401", "403", "404",
				"503");
		assertThat(responsesOf("/customers/{id}/active", "delete")).containsOnlyKeys("204", "400", "401", "403", "404",
				"503");
	}

	// The 403 of each route names the profiles that may call it, from the same
	// rules the service enforces.
	@Test
	void describesWhoMayCallEachRoute() {
		assertThat(forbiddenOf("/products", "get")).endsWith("only ADMIN, ATTENDANT, STOCK_CLERK, FINANCE may call it");
		assertThat(forbiddenOf("/products", "post")).endsWith("only ADMIN may call it");
		assertThat(forbiddenOf("/products/{id}/active", "delete")).endsWith("only ADMIN may call it");
		assertThat(forbiddenOf("/customers/{id}", "get")).endsWith("only ADMIN, ATTENDANT, FINANCE may call it");
		assertThat(forbiddenOf("/customers/{id}", "put")).endsWith("only ADMIN, ATTENDANT may call it");
		assertThat(forbiddenOf("/customers/{id}/active", "put")).endsWith("only ADMIN may call it");
		assertThat(forbiddenOf("/customers/{id}", "delete")).endsWith("only ADMIN may call it");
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
	void describesTheHeadersOfTheVersions() {
		assertThat(this.mvc.get().uri("/v3/api-docs")).bodyJson()
			.extractingPath("$.paths['/customers'].post.responses['201'].headers")
			.asMap()
			.containsOnlyKeys("Location", "ETag");
		assertThat(this.mvc.get().uri("/v3/api-docs")).bodyJson()
			.extractingPath("$.paths['/products/{id}'].put.responses['200'].headers")
			.asMap()
			.containsOnlyKeys("ETag");
		assertThat(this.mvc.get().uri("/v3/api-docs")).bodyJson()
			.extractingPath("$.paths['/customers/{id}'].get.parameters[*].name")
			.asArray()
			.containsExactly("id", "If-None-Match");
		assertThat(this.mvc.get().uri("/v3/api-docs")).bodyJson()
			.extractingPath("$.paths['/customers/{id}'].put.parameters[?(@.name == 'If-Match')].required")
			.asArray()
			.containsExactly(true);
	}

	@Test
	void describesTheHeadersOfADeletion() {
		assertThat(this.mvc.get().uri("/v3/api-docs")).bodyJson()
			.extractingPath(
					"$.paths['/customers/{id}'].delete.parameters[?(@.in == 'header' && @.required == true)].name")
			.asArray()
			.containsExactlyInAnyOrder("If-Match", "Deletion-Confirmation");
	}

	@Test
	void describesTheRuleOfTheDocument() {
		assertThat(this.mvc.get().uri("/v3/api-docs")).bodyJson()
			.extractingPath("$.components.schemas.CustomerInput.properties.document")
			.asMap()
			.containsEntry("pattern", ApiDocumentation.DOCUMENT_PATTERN)
			.containsEntry("description", ApiDocumentation.DOCUMENT_RULE);
	}

	// The pattern of the description takes the documents the API takes,
	// alphanumeric CNPJ included, and refuses the shapes it refuses.
	@ParameterizedTest
	@ValueSource(strings = { "52998224725", "11444777000161", "12ABC34501DE35" })
	void describesAPatternThatTakesTheDocumentsOfTheApi(String document) {
		assertThat(document).matches(ApiDocumentation.DOCUMENT_PATTERN);
	}

	@ParameterizedTest
	@ValueSource(strings = { "529.982.247-25", "12abc34501de35", "5299822472", "12ABC34501DE3A" })
	void describesAPatternThatRefusesOtherShapes(String document) {
		assertThat(document).doesNotMatch(ApiDocumentation.DOCUMENT_PATTERN);
	}

	// The limits of each field are those the API checks: a field that may not
	// be blank has at least one character, and a pattern covers the whole value.
	@Test
	void describesTheLimitsOfEachFieldAsTheApiChecksThem() {
		assertThat(this.mvc.get().uri("/v3/api-docs")).bodyJson()
			.extractingPath("$.components.schemas.ProductInput.properties")
			.isEqualTo(Map.of("sku",
					Map.of("type", "string", "maxLength", 32, "minLength", 0, "pattern", "^([A-Z0-9]+(-[A-Z0-9]+)*)$"),
					"name", Map.of("type", "string", "maxLength", 120, "minLength", 1), "description",
					Map.of("type", "string", "maxLength", 2000, "minLength", 0), "category",
					Map.of("type", "string", "enum", java.util.List.of("KITCHEN", "OFFICE", "CLEANING", "APPLIANCES")),
					"priceCents", Map.of("type", "integer", "format", "int64", "minimum", 0), "minimumStock",
					Map.of("type", "integer", "format", "int32", "minimum", 0)));
		assertThat(this.mvc.get().uri("/v3/api-docs")).bodyJson()
			.extractingPath("$.components.schemas.AddressInput.properties.postalCode.pattern")
			.isEqualTo("^([0-9]{8})$");
		assertThat(this.mvc.get().uri("/v3/api-docs")).bodyJson()
			.extractingPath("$.components.schemas.CustomerInput.properties.phone.pattern")
			.isEqualTo("^([0-9]{10,11})$");
		assertThat(this.mvc.get().uri("/v3/api-docs")).bodyJson()
			.extractingPath("$.components.schemas.AddressInput.properties.complement.minLength")
			.isEqualTo(0);
		assertThat(this.mvc.get().uri("/v3/api-docs")).bodyJson()
			.extractingPath("$.components.schemas.AddressInput.properties.street.minLength")
			.isEqualTo(1);
	}

	// Every field of an answer is always there, so the generated types make
	// none of them optional; the complement of an address may be null.
	@Test
	void describesEveryFieldOfAnAnswerAsPresent() {
		assertThat(this.mvc.get().uri("/v3/api-docs")).bodyJson()
			.extractingPath("$.components.schemas.CustomerModel.required")
			.asArray()
			.contains("id", "kind", "name", "document", "email", "phone", "address", "active", "createdAt", "updatedAt",
					"version");
		assertThat(this.mvc.get().uri("/v3/api-docs")).bodyJson()
			.extractingPath("$.components.schemas.AddressModel.properties.complement.type")
			.asArray()
			.containsExactlyInAnyOrder("string", "null");
		assertThat(this.mvc.get().uri("/v3/api-docs")).bodyJson()
			.extractingPath("$.components.schemas.PageModelProductSummaryModel.required")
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
			.as("contracts/masterdata-service.openapi.json is out of date: run "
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
