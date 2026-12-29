package br.com.pedimova.payment.api.openapi;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import br.com.pedimova.payment.core.security.AccessRules;
import io.swagger.v3.oas.models.Components;
import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.Operation;
import io.swagger.v3.oas.models.PathItem.HttpMethod;
import io.swagger.v3.oas.models.info.Info;
import io.swagger.v3.oas.models.media.Content;
import io.swagger.v3.oas.models.media.JsonSchema;
import io.swagger.v3.oas.models.media.MediaType;
import io.swagger.v3.oas.models.media.Schema;
import io.swagger.v3.oas.models.responses.ApiResponse;
import io.swagger.v3.oas.models.responses.ApiResponses;
import io.swagger.v3.oas.models.security.SecurityRequirement;
import io.swagger.v3.oas.models.security.SecurityScheme;
import org.springdoc.core.customizers.OpenApiCustomizer;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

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
	OpenAPI paymentOpenApi() {
		return new OpenAPI()
			.info(new Info().title("Pedimova payment service")
				.version("1")
				.description("The payments of Pedimova. Lists come in pages of 20, numbered from 1; errors follow "
						+ "RFC 9457 (application/problem+json). Every route needs an access token of the Pedimova "
						+ "identity provider, and the profiles of the token decide what it may do."))
			.components(new Components().addSecuritySchemes(SECURITY_SCHEME,
					new SecurityScheme().type(SecurityScheme.Type.HTTP)
						.scheme("bearer")
						.bearerFormat("JWT")
						.description("Access token of the Keycloak realm pedimova, signed with RS256, with "
								+ "pedimova-payments in its audience. The profiles are the realm roles ADMIN, "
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
			Map<String, Schema> schemas = openApi.getComponents().getSchemas();
			allowNull(schemas.get("PaymentSummaryModel"), "expiresAt", "labSession");
			allowNull(schemas.get("PaymentModel"), "declineReason", "nextAttemptAt", "charge", "refund", "labSession");
			allowNull(schemas.get("ChargeModel"), "pixCode", "expiresAt", "cardLastDigits");
			allowNull(schemas.get("ProviderAttemptModel"), "responseTimeMs");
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
		if (path.contains("{")) {
			responses.addApiResponse("404", problem("There is no such payment"));
		}
		if (method == HttpMethod.POST) {
			responses.addApiResponse("403",
					problem("Only ADMIN may call this route; and, for a payment of the lab, only from the session that "
							+ "created its order, with the header X-Lab-Session (type is "
							+ "urn:pedimova:problem:another-lab-session)"));
			responses.addApiResponse("409", problem("The payment is not waiting to be paid (type is "
					+ "urn:pedimova:problem:not-waiting-for-payment)"));
			responses.addApiResponse("503", problem("The payment provider does not answer (type is "
					+ "urn:pedimova:problem:provider-unavailable); or the token could not be checked"));
		}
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
		return new JsonSchema().types(Set.of("object"))
			.description("An error, in the format of RFC 9457")
			.properties(properties)
			.required(List.of("title", "status"));
	}

	private static Schema<?> fieldProblemSchema() {
		Map<String, Schema> properties = new LinkedHashMap<>();
		properties.put("pointer", new JsonSchema().types(Set.of("string"))
			.description("JSON Pointer (RFC 6901) to the field, such as #/amountCents"));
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
