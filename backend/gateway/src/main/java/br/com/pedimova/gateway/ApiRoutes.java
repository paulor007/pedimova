package br.com.pedimova.gateway;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpHeaders;
import org.springframework.http.server.PathContainer.PathSegment;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.servlet.function.RequestPredicate;
import org.springframework.web.servlet.function.RequestPredicates;
import org.springframework.web.servlet.function.RouterFunction;
import org.springframework.web.servlet.function.ServerResponse;

import static org.springframework.cloud.gateway.server.mvc.filter.BeforeFilterFunctions.removeRequestHeader;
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
 * A call gets here only with a valid access token (SecurityConfiguration), which goes on
 * to the service as it came.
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

	@Bean
	RouterFunction<ServerResponse> inventoryRoutes(ServiceAddresses services) {
		return route("inventory").route(RequestPredicates.path("/api/stock/**").and(withoutDotSegments()), http())
			.before(uri(services.inventory()))
			.before(stripPrefix(1))
			.onError(ResourceAccessException.class,
					(failure, request) -> ServiceFailure.of((ResourceAccessException) failure).answer("inventory"))
			.build();
	}

	@Bean
	RouterFunction<ServerResponse> orderRoutes(ServiceAddresses services) {
		return route("orders").route(RequestPredicates.path("/api/orders/**").and(withoutDotSegments()), http())
			.before(uri(services.orders()))
			.before(stripPrefix(1))
			.onError(ResourceAccessException.class,
					(failure, request) -> ServiceFailure.of((ResourceAccessException) failure).answer("orders"))
			.build();
	}

	@Bean
	RouterFunction<ServerResponse> paymentRoutes(ServiceAddresses services) {
		return route("payments").route(RequestPredicates.path("/api/payments/**").and(withoutDotSegments()), http())
			.before(uri(services.payments()))
			.before(stripPrefix(1))
			.onError(ResourceAccessException.class,
					(failure, request) -> ServiceFailure.of((ResourceAccessException) failure).answer("payments"))
			.build();
	}

	@Bean
	RouterFunction<ServerResponse> notificationRoutes(ServiceAddresses services) {
		return route("notifications")
			.route(RequestPredicates.path("/api/notifications/**").and(withoutDotSegments()), http())
			.before(uri(services.notifications()))
			.before(stripPrefix(1))
			.onError(ResourceAccessException.class,
					(failure, request) -> ServiceFailure.of((ResourceAccessException) failure).answer("notifications"))
			.build();
	}

	@Bean
	RouterFunction<ServerResponse> opsRoutes(ServiceAddresses services) {
		return route("ops").route(RequestPredicates.path("/api/ops/**").and(withoutDotSegments()), http())
			.before(uri(services.ops()))
			.before(stripPrefix(1))
			.onError(ResourceAccessException.class,
					(failure, request) -> ServiceFailure.of((ResourceAccessException) failure).answer("ops"))
			.build();
	}

	/**
	 * The exchange of a card for a token (ADR 0025). With a real provider the page would
	 * call its address; the simulated one has none that a browser knows. The token of the
	 * person is of Pedimova and does not go on to it.
	 */
	@Bean
	RouterFunction<ServerResponse> cardRoutes(ServiceAddresses services) {
		return route("card-tokens").route(RequestPredicates.POST("/api/card-tokens"), http())
			.before(uri(services.provider()))
			.before(stripPrefix(1))
			.before(removeRequestHeader(HttpHeaders.AUTHORIZATION))
			.onError(ResourceAccessException.class,
					(failure, request) -> ServiceFailure.of((ResourceAccessException) failure)
						.answer("payment provider"))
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
