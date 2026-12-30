package br.com.pedimova.masterdata.core.security;

import java.net.URI;
import java.time.Duration;
import java.util.List;

import br.com.pedimova.masterdata.core.web.ApiHeaders;

import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.ObjectPostProcessor;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.annotation.web.configurers.AuthorizeHttpRequestsConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.oauth2.jwt.JwtTimestampValidator;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationConverter;
import org.springframework.security.oauth2.server.resource.web.authentication.BearerTokenAuthenticationFilter;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.servlet.util.matcher.PathPatternRequestMatcher;
import org.springframework.security.web.util.matcher.NegatedRequestMatcher;
import org.springframework.security.web.util.matcher.OrRequestMatcher;
import org.springframework.security.web.util.matcher.RequestMatcher;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;
import org.springframework.web.servlet.HandlerExceptionResolver;

/**
 * The service protects itself, with or without a gateway in front (ADR 0014): every route
 * of products and customers needs an access token of the identity provider, signed by its
 * keys, from its issuer, for this service (audience pedimova-masterdata) and still valid;
 * the profiles of the token then decide what it may do (AccessRules).
 *
 * <p>
 * The API keeps no session and reads no cookie: the token comes in the Authorization
 * header of each request, which a page of another site cannot add on its own. That is why
 * CSRF protection is off. Only the health check and the API description answer without a
 * token.
 */
@Configuration(proxyBeanMethods = false)
@EnableConfigurationProperties(SecurityProperties.class)
class SecurityConfiguration {

	/**
	 * How far apart the clocks of the provider and of the service may be. The gateway
	 * tolerates the same (ADR 0019).
	 */
	static final Duration CLOCK_TOLERANCE = Duration.ofSeconds(15);

	/**
	 * What only the other programs of the network call, straight and in plain HTTP: no
	 * route of the gateway leads to them.
	 */
	private static final RequestMatcher CALLS_OF_THE_NETWORK = new OrRequestMatcher(
			PathPatternRequestMatcher.withDefaults().matcher("/actuator/health/**"),
			PathPatternRequestMatcher.withDefaults().matcher("/internal/**"));

	@Bean
	SecurityFilterChain apiSecurity(HttpSecurity http, SecurityProblems problems, SecurityProperties properties,
			@Value("${spring.security.oauth2.resourceserver.jwt.issuer-uri:}") String issuer,
			@Value("${spring.security.oauth2.resourceserver.jwt.jwk-set-uri:}") String keys) throws Exception {
		if (properties.requireHttps()) {
			requireHttps("spring.security.oauth2.resourceserver.jwt.issuer-uri", issuer);
			requireHttps("spring.security.oauth2.resourceserver.jwt.jwk-set-uri", keys, properties.privateHosts());
			http.redirectToHttps((https) -> {
				if (!properties.privateHosts().isEmpty()) {
					https.requestMatchers(new NegatedRequestMatcher(CALLS_OF_THE_NETWORK));
				}
			});
		}
		http.csrf(AbstractHttpConfigurer::disable)
			.sessionManagement((session) -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
			.cors(Customizer.withDefaults())
			.authorizeHttpRequests(SecurityConfiguration::authorize)
			.oauth2ResourceServer((server) -> server.jwt((jwt) -> jwt.jwtAuthenticationConverter(profilesOfTheToken()))
				.authenticationEntryPoint(problems)
				.accessDeniedHandler(problems)
				// A token that cannot be checked, because the keys of the identity
				// provider cannot be read, answers 503 instead of failing the request.
				.withObjectPostProcessor(new ObjectPostProcessor<BearerTokenAuthenticationFilter>() {
					@Override
					public <O extends BearerTokenAuthenticationFilter> O postProcess(O filter) {
						filter.setAuthenticationFailureHandler(problems);
						return filter;
					}
				}))
			.exceptionHandling(
					(exceptions) -> exceptions.authenticationEntryPoint(problems).accessDeniedHandler(problems));
		return http.build();
	}

	private static void authorize(
			AuthorizeHttpRequestsConfigurer<HttpSecurity>.AuthorizationManagerRequestMatcherRegistry requests) {
		requests.requestMatchers("/error").permitAll();
		requests.requestMatchers(HttpMethod.GET, "/actuator/health", "/actuator/health/**").permitAll();
		requests
			.requestMatchers(HttpMethod.GET, "/v3/api-docs", "/v3/api-docs/**", "/swagger-ui.html", "/swagger-ui/**")
			.permitAll();
		for (AccessRules.Rule rule : AccessRules.RULES) {
			String[] patterns = rule.patterns().toArray(String[]::new);
			var matched = (rule.method() != null) ? requests.requestMatchers(rule.method(), patterns)
					: requests.requestMatchers(patterns);
			matched.hasAnyRole(rule.profileNames());
		}
		// For the other services, never for a person; the gateway does not open it.
		requests.requestMatchers(HttpMethod.PUT, "/internal/products/*/use").hasRole(RealmRoles.RECORD_USE);
		requests.requestMatchers(HttpMethod.POST, "/internal/order-records").hasRole(RealmRoles.ORDER_RECORDS);
		// A route no rule names is refused to everyone, so a new route stays
		// closed until it gets a rule.
		requests.anyRequest().denyAll();
	}

	private static JwtAuthenticationConverter profilesOfTheToken() {
		JwtAuthenticationConverter converter = new JwtAuthenticationConverter();
		converter.setJwtGrantedAuthoritiesConverter(new RealmRoles());
		return converter;
	}

	static void requireHttps(String property, String value) {
		if (value == null || !value.startsWith("https://")) {
			throw new IllegalStateException(property + " must use HTTPS when pedimova.security.require-https is on");
		}
	}

	/** The same, but for the programs that answer inside the private network. */
	static void requireHttps(String property, String value, List<String> privateHosts) {
		boolean inside = value != null && value.startsWith("http://")
				&& privateHosts.contains(URI.create(value).getHost());
		if (!inside) {
			requireHttps(property, value);
		}
	}

	/**
	 * The dates of a token. One without an expiry would never expire, so it is refused;
	 * Keycloak gives every token one. Spring Boot adds this check to those of the
	 * signature, the issuer and the audience.
	 */
	@Bean
	JwtTimestampValidator validity() {
		JwtTimestampValidator validity = new JwtTimestampValidator(CLOCK_TOLERANCE);
		validity.setAllowEmptyExpiryClaim(false);
		return validity;
	}

	@Bean
	SecurityProblems securityProblems(@Qualifier("handlerExceptionResolver") HandlerExceptionResolver resolver) {
		return new SecurityProblems(resolver);
	}

	/**
	 * CORS for the origins of pedimova.security.allowed-origins, and for no other. The
	 * token travels in a header, not in a cookie, so credentials stay off.
	 */
	@Bean
	CorsConfigurationSource corsConfigurationSource(SecurityProperties properties) {
		UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
		if (!properties.allowedOrigins().isEmpty()) {
			CorsConfiguration cors = new CorsConfiguration();
			cors.setAllowedOrigins(properties.allowedOrigins());
			cors.setAllowedMethods(List.of("GET", "POST", "PUT", "DELETE"));
			cors.setAllowedHeaders(List.of(HttpHeaders.AUTHORIZATION, HttpHeaders.CONTENT_TYPE, HttpHeaders.IF_MATCH,
					HttpHeaders.IF_NONE_MATCH, ApiHeaders.DELETION_CONFIRMATION));
			cors.setExposedHeaders(List.of(HttpHeaders.ETAG, HttpHeaders.LOCATION));
			cors.setAllowCredentials(false);
			cors.setMaxAge(Duration.ofMinutes(10));
			source.registerCorsConfiguration("/**", cors);
		}
		return source;
	}

}
