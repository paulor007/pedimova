package br.com.pedimova.gateway;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.server.PathContainer.PathSegment;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.servlet.function.RequestPredicate;
import org.springframework.web.servlet.function.RequestPredicates;
import org.springframework.web.servlet.function.RouterFunction;
import org.springframework.web.servlet.function.ServerResponse;

import static org.springframework.cloud.gateway.server.mvc.filter.BeforeFilterFunctions.stripPrefix;
import static org.springframework.cloud.gateway.server.mvc.filter.BeforeFilterFunctions.uri;
import static org.springframework.cloud.gateway.server.mvc.handler.GatewayRouterFunctions.route;
import static org.springframework.cloud.gateway.server.mvc.handler.HandlerFunctions.http;

/**
 * What the gateway opens to the screens (ADR 0018). Each route is named here; whatever is
 * not, such as the health check or the API description of a service, answers 404 and
 * never reaches one.
 *
 * <p>
 * The gateway passes the access token on without reading it: each service checks the
 * token and the profile by itself (ADR 0014).
 */
@Configuration(proxyBeanMethods = false)
class ApiRoutes {

	@Bean
	RouterFunction<ServerResponse> masterdataRoutes(ServiceAddresses services) {
		return route("masterdata")
			.route(RequestPredicates.path("/api/products/**")
				.or(RequestPredicates.path("/api/customers/**"))
				.and(withoutDotSegments()), http())
			.before(uri(services.masterdata()))
			.before(stripPrefix(1))
			.onError(ResourceAccessException.class,
					(failure, request) -> ServiceFailure.of((ResourceAccessException) failure).answer("masterdata"))
			.build();
	}

	/**
	 * The path goes to the service as it came. One such as /api/products/../../actuator
	 * would match a route here and mean another address there, so it matches none.
	 */
	private static RequestPredicate withoutDotSegments() {
		return (request) -> request.requestPath()
			.elements()
			.stream()
			.filter(PathSegment.class::isInstance)
			.map((element) -> ((PathSegment) element).valueToMatch())
			.noneMatch((segment) -> ".".equals(segment) || "..".equals(segment));
	}

}
