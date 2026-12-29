package br.com.pedimova.order.api.openapi;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import br.com.pedimova.order.core.security.AccessRules;
import br.com.pedimova.order.core.web.ApiHeaders;
import io.swagger.v3.oas.models.Components;
import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.Operation;
import io.swagger.v3.oas.models.PathItem.HttpMethod;
import io.swagger.v3.oas.models.info.Info;
import io.swagger.v3.oas.models.headers.Header;
import io.swagger.v3.oas.models.media.Content;
import io.swagger.v3.oas.models.media.JsonSchema;
import io.swagger.v3.oas.models.media.MediaType;
import io.swagger.v3.oas.models.media.Schema;
import io.swagger.v3.oas.models.parameters.Parameter;
import io.swagger.v3.oas.models.responses.ApiResponse;
import io.swagger.v3.oas.models.responses.ApiResponses;
import io.swagger.v3.oas.models.security.SecurityRequirement;
import io.swagger.v3.oas.models.security.SecurityScheme;
import org.springdoc.core.customizers.OpenApiCustomizer;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpHeaders;

/**
 * Completes the description that springdoc reads from the controllers with what it cannot
 * read there: the type of each answer and the errors each route can give. The frontend
 * generates its types from this description, so it has to say what the API really does.
 */
@Configuration
class ApiDocumentation {

	private static final String JSON = "application/json";

	private static final String PROBLEM_JSON = "application/problem+json";

	private static final String PROBLEM = "Problem";

	private static final String FIELD_PROBLEM = "FieldProblem";

	private static final String SECURITY_SCHEME = "keycloak";

	@Bean
	OpenAPI orderOpenApi() {
		return new OpenAPI()
			.info(new Info().title("Pedimova order service")
				.version("1")
				.description("The orders of Pedimova. Lists come in pages of 20, numbered from 1; errors follow "
						+ "RFC 9457 (application/problem+json). Every route needs an access token of the Pedimova "
						+ "identity provider, and the profiles of the token decide what it may do."))
			.components(new Components().addSecuritySchemes(SECURITY_SCHEME,
					new SecurityScheme().type(SecurityScheme.Type.HTTP)
						.scheme("bearer")
						.bearerFormat("JWT")
						.description("Access token of the Keycloak realm pedimova, signed with RS256, with "
								+ "pedimova-orders in its audience. The profiles are the realm roles ADMIN, "
								+ "ATTENDANT, STOCK_CLERK and FINANCE.")))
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
			// Every field of an answer is always there; the frontend types would
			// otherwise make each one optional.
			openApi.getComponents().getSchemas().forEach((name, schema) -> {
				if (name.endsWith("Model") || name.startsWith("PageModel")) {
					schema.setRequired(new ArrayList<>(((Schema<?>) schema).getProperties().keySet()));
				}
			});
			allowNull(openApi.getComponents().getSchemas().get("OrderModel"), "cancellationReason", "trackingCode",
					"refund", "labSession");
			allowNull(openApi.getComponents().getSchemas().get("OrderSummaryModel"), "labSession");
			allowNull(openApi.getComponents().getSchemas().get("OrderIndicatorsModel"), "averageTicketCents");
			allowNull(openApi.getComponents().getSchemas().get("OrderInput"), "cardToken");
			allowNull(openApi.getComponents().getSchemas().get("ShipmentInput"), "trackingCode");
			allowNull(openApi.getComponents().getSchemas().get("OrderChangeModel"), "accountName", "accountProfile",
					"area", "note");
		};
	}

	private static void describe(String path, HttpMethod method, Operation operation) {
		ApiResponses responses = operation.getResponses();
		responses.values().forEach(ApiDocumentation::answerInJson);
		responses.addApiResponse("400",
				problem("A parameter or a field out of its rules; errors points at each field"));
		responses.addApiResponse("401", problem("No access token, or one that is not valid: signature, "
				+ "issuer, audience or validity. WWW-Authenticate says which"));
		AccessRules.ruleFor(org.springframework.http.HttpMethod.valueOf(method.name()), path)
			.ifPresent((rule) -> responses.addApiResponse("403", problem("The profiles of the token do not "
					+ "allow this route; only " + String.join(", ", rule.profileNames()) + " may call it")));
		responses.addApiResponse("503",
				problem("The token could not be checked, because the identity provider does not answer"));
		if (path.endsWith("/{number}")) {
			describeOneOrder(operation);
		}
		if (path.startsWith("/orders/{number}/")) {
			describeChange(operation);
		}
		else if (method == HttpMethod.POST) {
			describeCreation(operation);
		}
		if (path.endsWith("/cancellation")) {
			describeCancellation(operation);
		}
	}

	private static void describeOneOrder(Operation operation) {
		ApiResponses responses = operation.getResponses();
		withVersion(responses.get("200"));
		operation.addParametersItem(new Parameter().in("header")
			.name(HttpHeaders.IF_NONE_MATCH)
			.required(false)
			.description("The ETag of a read already made; the same version answers 304, without the body")
			.schema(new JsonSchema().types(Set.of("string"))));
		responses.addApiResponse("304",
				new ApiResponse().description("Not Modified: the version in If-None-Match is the current one")
					.headers(Map.of(HttpHeaders.ETAG, versionHeader())));
		responses.addApiResponse("404", problem("There is no order with this number"));
	}

	private static void describeCreation(Operation operation) {
		operation.getParameters()
			.stream()
			.filter((parameter) -> ApiHeaders.IDEMPOTENCY_KEY.equals(parameter.getName()))
			.forEach((parameter) -> parameter.setDescription("A UUID made for this order and sent again when "
					+ "asking again for the same one: the answer is then the order already created, as it is now"));
		ApiResponses responses = operation.getResponses();
		withVersion(responses.get("201"));
		responses.get("201")
			.getHeaders()
			.put(HttpHeaders.LOCATION, new Header().description("Address of the order")
				.schema(new JsonSchema().types(Set.of("string")).format("uri")));
		responses.addApiResponse("422",
				problem("The customer does not exist or is inactive (type is "
						+ "urn:pedimova:problem:customer-unavailable); or some product, listed in productIds, does not "
						+ "exist or is inactive (urn:pedimova:problem:products-unavailable); or the key already "
						+ "belongs to another order (urn:pedimova:problem:idempotency-key-reused)"));
		responses.addApiResponse("503",
				problem("The masterdata service did not confirm the customer and the products, and nothing was "
						+ "written (type is urn:pedimova:problem:masterdata-unavailable); or the token could not be "
						+ "checked"));
	}

	// What every change of an order has: the version it is made over, and the answers
	// about it.
	private static void describeChange(Operation operation) {
		operation.getParameters()
			.stream()
			.filter((parameter) -> HttpHeaders.IF_MATCH.equals(parameter.getName()))
			.forEach((parameter) -> parameter
				.setDescription("The ETag of the read the change starts from, exactly as it came"));
		ApiResponses responses = operation.getResponses();
		withVersion(responses.get("200"));
		responses.addApiResponse("404", problem("There is no order with this number"));
		responses.addApiResponse("409", problem("The order is not in the status this step starts from (type is "
				+ "urn:pedimova:problem:transition-not-allowed)"));
		responses.addApiResponse("412", problem("The order changed since the version in If-Match; read it again"));
		responses.addApiResponse("428", problem("If-Match is missing"));
	}

	private static void describeCancellation(Operation operation) {
		ApiResponses responses = operation.getResponses();
		responses.addApiResponse("403",
				problem("The profiles of the token do not allow this route (STOCK_CLERK), or not over this order: "
						+ "ADMIN and ATTENDANT cancel one that is not paid, and ADMIN and FINANCE one that is (type is "
						+ "urn:pedimova:problem:cancellation-not-allowed)"));
		responses.addApiResponse("409", problem("The order already left, or is already cancelled (type is "
				+ "urn:pedimova:problem:transition-not-allowed)"));
	}

	private static void withVersion(ApiResponse response) {
		Map<String, Header> headers = new LinkedHashMap<>();
		headers.put(HttpHeaders.ETAG, versionHeader());
		response.setHeaders(headers);
	}

	private static Header versionHeader() {
		return new Header().description("The version of the order").schema(new JsonSchema().types(Set.of("string")));
	}

	// A field that may have nothing in it is still there, with null.
	private static void allowNull(Schema<?> schema, String... properties) {
		for (String property : properties) {
			Schema<?> field = schema.getProperties().get(property);
			if (field.get$ref() != null) {
				// Another object, or null.
				schema.getProperties()
					.put(property, new JsonSchema().anyOf(
							List.of(new JsonSchema().$ref(field.get$ref()), new JsonSchema().types(Set.of("null")))));
				continue;
			}
			Set<String> types = new LinkedHashSet<>((field.getTypes() != null) ? field.getTypes() : Set.of("string"));
			types.add("null");
			field.setTypes(types);
			if (field.getEnum() != null) {
				field.addEnumItemObject(null);
			}
		}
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
		properties.put("productIds",
				new JsonSchema().types(Set.of("array"))
					.items(new JsonSchema().types(Set.of("string")).format("uuid"))
					.description("The products an order cannot have; only in products-unavailable"));
		return new JsonSchema().types(Set.of("object"))
			.description("An error, in the format of RFC 9457")
			.properties(properties)
			.required(List.of("title", "status"));
	}

	private static Schema<?> fieldProblemSchema() {
		Map<String, Schema> properties = new LinkedHashMap<>();
		properties.put("pointer", new JsonSchema().types(Set.of("string"))
			.description("JSON Pointer (RFC 6901) to the field, such as #/items/0/quantity"));
		properties.put("code", new JsonSchema().types(Set.of("string"))
			.description("The rule that refused the field, such as NotNull, Size, Max, Enum or Type"));
		properties.put("detail", new JsonSchema().types(Set.of("string"))
			.description("What the rule asks, in English, for developers; never the value sent"));
		return new JsonSchema().types(Set.of("object"))
			.description("A field of a request that a rule refused")
			.properties(properties)
			.required(List.of("pointer", "code", "detail"));
	}

}
