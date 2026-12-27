package br.com.pedimova.masterdata.api.openapi;

import java.lang.reflect.Field;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import br.com.pedimova.masterdata.api.model.input.AddressInput;
import br.com.pedimova.masterdata.api.model.input.CustomerInput;
import br.com.pedimova.masterdata.api.model.input.ProductInput;
import br.com.pedimova.masterdata.core.security.AccessRules;
import br.com.pedimova.masterdata.core.web.ApiHeaders;
import io.swagger.v3.oas.models.Components;
import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.Operation;
import io.swagger.v3.oas.models.PathItem.HttpMethod;
import io.swagger.v3.oas.models.headers.Header;
import io.swagger.v3.oas.models.info.Info;
import io.swagger.v3.oas.models.media.Content;
import io.swagger.v3.oas.models.media.JsonSchema;
import io.swagger.v3.oas.models.media.MediaType;
import io.swagger.v3.oas.models.media.Schema;
import io.swagger.v3.oas.models.parameters.Parameter;
import io.swagger.v3.oas.models.responses.ApiResponse;
import io.swagger.v3.oas.models.responses.ApiResponses;
import io.swagger.v3.oas.models.security.SecurityRequirement;
import io.swagger.v3.oas.models.security.SecurityScheme;
import jakarta.validation.constraints.NotBlank;
import org.springdoc.core.customizers.OpenApiCustomizer;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpHeaders;

/**
 * Completes the description that springdoc reads from the controllers with what it cannot
 * read there: the type of each answer, the errors each route can give, the headers of the
 * versions and the rule of the documents. The frontend generates its types from this
 * description, so it has to say what the API really does.
 */
@Configuration
class ApiDocumentation {

	private static final String JSON = "application/json";

	private static final String PROBLEM_JSON = "application/problem+json";

	private static final String PROBLEM = "Problem";

	private static final String FIELD_PROBLEM = "FieldProblem";

	// Every field of these models is always in the answer; the frontend types
	// would otherwise make each one optional.
	private static final Set<String> RESPONSE_MODELS = Set.of("ProductModel", "ProductSummaryModel", "CustomerModel",
			"CustomerSummaryModel", "AddressModel", "PageModelProductSummaryModel", "PageModelCustomerSummaryModel");

	static final String DOCUMENT_RULE = "CPF of a PERSON or CNPJ of a COMPANY, without punctuation: 11 digits "
			+ "for a CPF; 12 capital letters or digits followed by 2 digits for a CNPJ, which may be alphanumeric. "
			+ "The check digits must add up (modulo 11, each character worth its code minus that of '0'), and a "
			+ "number made of one repeated digit is refused. A document out of this rule answers 400 with the rule "
			+ "ValidDocument; a document of another customer answers 409 with the rule Unique.";

	// The bodies a client sends, with the classes that hold their rules.
	private static final Map<String, Class<?>> INPUTS = Map.of("ProductInput", ProductInput.class, "CustomerInput",
			CustomerInput.class, "AddressInput", AddressInput.class);

	static final String DOCUMENT_PATTERN = "^([0-9]{11}|[0-9A-Z]{12}[0-9]{2})$";

	static final String SECURITY_SCHEME = "keycloak";

	@Bean
	OpenAPI masterdataOpenApi() {
		return new OpenAPI()
			.info(new Info().title("Pedimova masterdata service")
				.version("1")
				.description("Products and customers of Pedimova. Lists come in pages of 20, numbered from 1; "
						+ "errors follow RFC 9457 (application/problem+json); a change sends the version it read "
						+ "in If-Match. Every route needs an access token of the Pedimova identity provider, "
						+ "and the profiles of the token decide what it may do."))
			.components(new Components()
				.addSecuritySchemes(SECURITY_SCHEME, new SecurityScheme().type(SecurityScheme.Type.HTTP)
					.scheme("bearer")
					.bearerFormat("JWT")
					.description("Access token of the Keycloak realm pedimova (OpenID Connect, authorization code "
							+ "with PKCE): signed with RS256, issued by the realm, with pedimova-masterdata in its "
							+ "audience. The profiles are the realm roles ADMIN, ATTENDANT, STOCK_CLERK and FINANCE.")))
			.addSecurityItem(new SecurityRequirement().addList(SECURITY_SCHEME));
	}

	@Bean
	OpenApiCustomizer describeAnswers() {
		return (openApi) -> {
			openApi.getComponents().addSchemas(FIELD_PROBLEM, fieldProblemSchema());
			openApi.getComponents().addSchemas(PROBLEM, problemSchema());
			openApi.getPaths()
				.forEach((path, item) -> item.readOperationsMap()
					.forEach((method, operation) -> describe(path, method, operation)));
			Map<String, Schema> schemas = openApi.getComponents().getSchemas();
			schemas.forEach((name, schema) -> {
				if (RESPONSE_MODELS.contains(name) && schema.getProperties() != null) {
					schema.setRequired(new ArrayList<>(schema.getProperties().keySet()));
				}
			});
			allowNull(schemas.get("AddressModel"), "complement");
			allowNull(schemas.get("AddressInput"), "complement");
			describeDocument(schemas.get("CustomerInput"));
			describeDocument(schemas.get("CustomerModel"));
			describeDocument(schemas.get("CustomerSummaryModel"));
			INPUTS.forEach((name, type) -> refuseBlank(schemas.get(name), type));
			schemas.values().forEach(ApiDocumentation::anchorPatterns);
		};
	}

	private static void describe(String path, HttpMethod method, Operation operation) {
		ApiResponses responses = operation.getResponses();
		responses.values().forEach(ApiDocumentation::answerInJson);
		boolean oneRecord = path.endsWith("/{id}");
		boolean change = method == HttpMethod.PUT && oneRecord;
		boolean deletion = method == HttpMethod.DELETE && oneRecord;
		if (method == HttpMethod.GET && oneRecord) {
			withVersion(responses.get("200"));
			operation.addParametersItem(new Parameter().in("header")
				.name(HttpHeaders.IF_NONE_MATCH)
				.required(false)
				.description("The ETag of a read already made; the same version answers 304, without the body")
				.schema(new JsonSchema().types(Set.of("string"))));
			responses.addApiResponse("304",
					new ApiResponse().description("Not Modified: the version in If-None-Match is the current one")
						.headers(Map.of(HttpHeaders.ETAG, versionHeader())));
		}
		if (method == HttpMethod.POST) {
			withVersion(responses.get("201"));
			responses.get("201")
				.getHeaders()
				.put(HttpHeaders.LOCATION, new Header().description("Address of the new record")
					.schema(new JsonSchema().types(Set.of("string")).format("uri")));
		}
		if (change) {
			withVersion(responses.get("200"));
		}
		responses.addApiResponse("400",
				problem("A parameter or a field out of its rules; errors points at each field"));
		responses.addApiResponse("401", problem("No access token, or one that is not valid: signature, "
				+ "issuer, audience or validity. WWW-Authenticate says which"));
		AccessRules.ruleFor(org.springframework.http.HttpMethod.valueOf(method.name()), path)
			.ifPresent((rule) -> responses.addApiResponse("403", problem("The profiles of the token do not "
					+ "allow this route; only " + String.join(", ", rule.profileNames()) + " may call it")));
		responses.addApiResponse("503",
				problem("The token could not be checked, because the identity provider does not answer"));
		if (path.contains("{id}")) {
			responses.addApiResponse("404", problem("There is no record with this id"));
		}
		if (method == HttpMethod.POST || change) {
			responses.addApiResponse("409", problem("A unique value, such as the SKU or the document, is taken "
					+ "(errors points at it, rule Unique); or another change of the same version came first"));
		}
		if (deletion) {
			describeConfirmation(operation);
			responses.addApiResponse("409", problem("An order or a stock movement already used the record, which can "
					+ "only be deactivated; type is urn:pedimova:problem:record-in-use"));
			responses.addApiResponse("422",
					problem("Deletion-Confirmation is not the SKU of the product or the document of the customer"));
		}
		if (change || deletion) {
			responses.addApiResponse("412", problem("The version in If-Match is not the current one: read the "
					+ "record again; a weak tag, a list of tags or a value that is not a version also answers 412"));
			responses.addApiResponse("428",
					problem("If-Match is missing, or is *: the change must name the " + "version it was made over"));
		}
	}

	private static void describeConfirmation(Operation operation) {
		operation.getParameters()
			.stream()
			.filter((parameter) -> ApiHeaders.DELETION_CONFIRMATION.equals(parameter.getName()))
			.forEach(
					(parameter) -> parameter.setDescription("What the person typed to confirm the deletion: the SKU of "
							+ "the product, or the CPF or CNPJ of the customer, without punctuation"));
	}

	// springdoc writes */* when the controller does not name the type; the
	// answers are JSON, written by Jackson.
	private static void answerInJson(ApiResponse response) {
		Content content = response.getContent();
		if (content != null && content.containsKey("*/*")) {
			MediaType media = content.remove("*/*");
			content.addMediaType(JSON, media);
		}
	}

	private static void withVersion(ApiResponse response) {
		if (response.getHeaders() == null) {
			response.setHeaders(new LinkedHashMap<>());
		}
		response.getHeaders().put(HttpHeaders.ETAG, versionHeader());
	}

	private static Header versionHeader() {
		return new Header().description("The version of the record, such as \"3\"; a change sends it in If-Match")
			.schema(new JsonSchema().types(Set.of("string")));
	}

	private static ApiResponse problem(String description) {
		return new ApiResponse().description(description)
			.content(new Content().addMediaType(PROBLEM_JSON,
					new MediaType().schema(new JsonSchema().$ref("#/components/schemas/" + PROBLEM))));
	}

	// The shape of RFC 9457, with the list of fields of this API.
	private static Schema<?> problemSchema() {
		Map<String, Schema> properties = new LinkedHashMap<>();
		properties.put("type", new JsonSchema().types(Set.of("string")).format("uri"));
		properties.put("title", new JsonSchema().types(Set.of("string")));
		properties.put("status", new JsonSchema().types(Set.of("integer")).format("int32"));
		properties.put("detail", new JsonSchema().types(Set.of("string")));
		properties.put("instance", new JsonSchema().types(Set.of("string")).format("uri"));
		properties.put("errors",
				new JsonSchema().types(Set.of("array"))
					.items(new JsonSchema().$ref("#/components/schemas/" + FIELD_PROBLEM))
					.description("Each field out of its rules; only in errors about fields"));
		return new JsonSchema().types(Set.of("object"))
			.description("An error, in the format of RFC 9457")
			.properties(properties)
			.required(List.of("title", "status"));
	}

	private static Schema<?> fieldProblemSchema() {
		Map<String, Schema> properties = new LinkedHashMap<>();
		properties.put("pointer", new JsonSchema().types(Set.of("string"))
			.description("JSON Pointer (RFC 6901) to the field, such as #/address/postalCode"));
		properties.put("code",
				new JsonSchema().types(Set.of("string"))
					.description("The rule that refused the field, such as NotBlank, Size, Pattern, Unique, "
							+ "ValidDocument, Enum or Type"));
		properties.put("detail", new JsonSchema().types(Set.of("string"))
			.description("What the rule asks, in English, for developers; never the value sent"));
		return new JsonSchema().types(Set.of("object"))
			.description("A field of a request that a rule refused")
			.properties(properties)
			.required(List.of("pointer", "code", "detail"));
	}

	// @NotBlank refuses an empty value, but springdoc writes the minLength of
	// @Size, 0, over the 1 it reads from @NotBlank.
	private static void refuseBlank(Schema<?> schema, Class<?> type) {
		if (schema == null || schema.getProperties() == null) {
			return;
		}
		for (Field field : type.getDeclaredFields()) {
			Schema<?> property = schema.getProperties().get(field.getName());
			if (property != null && field.isAnnotationPresent(NotBlank.class)) {
				property.setMinLength(1);
			}
		}
	}

	// Bean Validation matches @Pattern against the whole value, but a pattern
	// of JSON Schema matches any part of it unless it is anchored.
	private static void anchorPatterns(Schema<?> schema) {
		if (schema.getProperties() == null) {
			return;
		}
		schema.getProperties().values().forEach((property) -> {
			String pattern = property.getPattern();
			if (pattern != null && !(pattern.startsWith("^") && pattern.endsWith("$"))) {
				property.setPattern("^(" + pattern + ")$");
			}
		});
	}

	private static void allowNull(Schema<?> schema, String property) {
		if (schema == null || schema.getProperties() == null || schema.getProperties().get(property) == null) {
			return;
		}
		Schema<?> field = schema.getProperties().get(property);
		Set<String> types = new LinkedHashSet<>((field.getTypes() != null) ? field.getTypes() : Set.of("string"));
		types.add("null");
		field.setTypes(types);
	}

	private static void describeDocument(Schema<?> schema) {
		if (schema == null || schema.getProperties() == null || schema.getProperties().get("document") == null) {
			return;
		}
		schema.getProperties().get("document").description(DOCUMENT_RULE).pattern(DOCUMENT_PATTERN);
	}

}
