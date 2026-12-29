package br.com.pedimova.ops.api.openapi;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import br.com.pedimova.ops.core.security.AccessRules;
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

	private static final String SECURITY_SCHEME = "keycloak";

	@Bean
	OpenAPI opsOpenApi() {
		return new OpenAPI().info(new Info().title("Pedimova ops service")
			.version("1")
			.description(
					"The trail of the events, the messages that failed, and how the platform is. Errors follow RFC 9457 "
							+ "(application/problem+json). Every route needs an access token of the Pedimova "
							+ "identity provider, and the profiles of the token decide what it may do."))
			.components(new Components().addSecuritySchemes(SECURITY_SCHEME,
					new SecurityScheme().type(SecurityScheme.Type.HTTP)
						.scheme("bearer")
						.bearerFormat("JWT")
						.description("Access token of the Keycloak realm pedimova, signed with RS256, with "
								+ "pedimova-ops in its audience. The profiles are the realm roles ADMIN, "
								+ "ATTENDANT, STOCK_CLERK and FINANCE.")))
			.addSecurityItem(new SecurityRequirement().addList(SECURITY_SCHEME));
	}

	@Bean
	OpenApiCustomizer describeAnswers() {
		return (openApi) -> {
			openApi.getComponents().addSchemas(PROBLEM, problemSchema());
			openApi.getPaths()
				.forEach((path, item) -> item.readOperationsMap()
					.forEach((method, operation) -> describe(path, method, operation)));
			// Every field of an answer is always there; the frontend types would
			// otherwise make each one optional.
			openApi.getComponents().getSchemas().forEach((name, schema) -> {
				if (name.endsWith("Model")) {
					schema.setRequired(new ArrayList<>(((Schema<?>) schema).getProperties().keySet()));
				}
			});
			Map<String, Schema> schemas = openApi.getComponents().getSchemas();
			List.of("EventModel", "EventDetailModel")
				.forEach((name) -> allowNull(schemas.get(name), "orderNumber", "traceId"));
			allowNull(schemas.get("DeliveryModel"), "attempts", "nextTryAt", "reason", "decidedBy", "decidedAt");
			allowNull(schemas.get("DeadLetterModel"), "eventId", "type", "orderNumber", "diedAt", "reason", "attempts",
					"traceId", "labSession");
			allowNull(schemas.get("LabModel"), "session", "nextPlaceAt");
			allowNull(schemas.get("MonitoringModel"), "queues");
			allowNull(schemas.get("ProgramModel"), "answerMs", "calls");
			allowNull(schemas.get("CallsModel"), "p95Ms");
			allowNull(schemas.get("CircuitModel"), "session", "state");
		};
	}

	private static void describe(String path, HttpMethod method, Operation operation) {
		ApiResponses responses = operation.getResponses();
		responses.values().forEach(ApiDocumentation::answerInJson);
		responses.addApiResponse("400", problem("A parameter that does not convert, such as a number with letters"));
		responses.addApiResponse("401", problem("No access token, or one that is not valid: signature, "
				+ "issuer, audience or validity. WWW-Authenticate says which"));
		AccessRules.ruleFor(org.springframework.http.HttpMethod.valueOf(method.name()), path)
			.ifPresent((rule) -> responses.addApiResponse("403", problem("The profiles of the token do not "
					+ "allow this route; only " + String.join(", ", rule.profileNames()) + " may call it"
					+ (path.startsWith("/ops/dead-letters/{") ? "; or the message is of a session of the lab that is "
							+ "open, and X-Lab-Session is not its key (type is urn:pedimova:problem:another-lab-session)"
							: ""))));
		if (path.startsWith("/ops/lab/")) {
			responses.addApiResponse("409",
					problem(path.endsWith("/sessions")
							? "Every place is taken (type is urn:pedimova:problem:lab-full); nextPlaceAt says when one "
									+ "may open"
							: "X-Lab-Session has no session that is open (type is "
									+ "urn:pedimova:problem:lab-session-not-open)"));
		}
		else if (path.contains("{")) {
			responses.addApiResponse("404", problem(path.startsWith("/ops/events") ? "No event with that id"
					: "The message is no longer in the dead letter queue"));
		}
		responses.addApiResponse("503",
				problem("The token could not be checked, because the identity provider does not answer"
						+ (path.startsWith("/ops/dead-letters")
								? "; or RabbitMQ does not, with the type urn:pedimova:problem:broker-unavailable"
								: "")));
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
			Set<String> types = new LinkedHashSet<>(field.getTypes());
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

	// The shape of RFC 9457.
	private static Schema<?> problemSchema() {
		Map<String, Schema> properties = new LinkedHashMap<>();
		properties.put("type", new JsonSchema().types(Set.of("string")).format("uri"));
		properties.put("title", new JsonSchema().types(Set.of("string")));
		properties.put("status", new JsonSchema().types(Set.of("integer")).format("int32"));
		properties.put("detail", new JsonSchema().types(Set.of("string")));
		properties.put("instance", new JsonSchema().types(Set.of("string")).format("uri"));
		return new JsonSchema().types(Set.of("object"))
			.description("An error, in the format of RFC 9457")
			.properties(properties)
			.required(List.of("title", "status"));
	}

}
