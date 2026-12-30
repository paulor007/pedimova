package br.com.pedimova.order.core.security;

import java.net.URI;
import java.time.Duration;
import java.util.List;

import br.com.pedimova.order.core.tracing.LabSession;
import br.com.pedimova.order.core.web.ApiHeaders;

import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.security.oauth2.server.resource.autoconfigure.JwkSetUriJwtDecoderBuilderCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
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
import org.springframework.security.web.util.matcher.RequestMatcher;
import org.springframework.web.client.RestTemplate;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;
import org.springframework.web.servlet.HandlerExceptionResolver;

/**
 * The service protects itself, with or without a gateway in front (ADR 0014): every route
 * of the orders needs an access token of the identity provider, signed by its keys, from
 * its issuer, for this service (audience pedimova-orders) and still valid; the profiles
 * of the token then decide what it may do (AccessRules).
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
	 * route of the gateway leads to it.
	 */
	private static final RequestMatcher CALLS_OF_THE_NETWORK = PathPatternRequestMatcher.withDefaults()
		.matcher("/actuator/health/**");

	@Bean
	SecurityFilterChain apiSecurity(HttpSecurity http, SecurityProblems problems, SecurityProperties properties,
			@Value("${spring.security.oauth2.resourceserver.jwt.issuer-uri:}") String issuer,
			@Value("${spring.security.oauth2.resourceserver.jwt.jwk-set-uri:}") String keys,
			@Value("${spring.security.oauth2.client.provider.keycloak.token-uri:}") String tokens,
			@Value("${pedimova.masterdata.address:}") String masterdata) throws Exception {
		if (properties.requireHttps()) {
			requireHttps("spring.security.oauth2.resourceserver.jwt.issuer-uri", issuer);
			requireHttps("spring.security.oauth2.resourceserver.jwt.jwk-set-uri", keys, properties.privateHosts());
			// The first receives the secret of this service; the second, its token.
			requireHttps("spring.security.oauth2.client.provider.keycloak.token-uri", tokens,
					properties.privateHosts());
			requireHttps("pedimova.masterdata.address", masterdata, properties.privateHosts());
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
			requests.requestMatchers(rule.method(), patterns).hasAnyRole(rule.profileNames());
		}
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

	/**
	 * The keys of the provider are read within the time of the gateway, which waits 10
	 * seconds for this service; the default would wait for 30.
	 */
	@Bean
	@SuppressWarnings("removal") // Spring Security still takes nothing else here
	JwkSetUriJwtDecoderBuilderCustomizer keysWithoutALongWait() {
		SimpleClientHttpRequestFactory requests = new SimpleClientHttpRequestFactory();
		requests.setConnectTimeout(Duration.ofSeconds(2));
		requests.setReadTimeout(Duration.ofSeconds(3));
		return (builder) -> builder.restOperations(new RestTemplate(requests));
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
			cors.setAllowedMethods(List.of("GET", "POST"));
			cors.setAllowedHeaders(List.of(HttpHeaders.AUTHORIZATION, HttpHeaders.CONTENT_TYPE, HttpHeaders.IF_MATCH,
					HttpHeaders.IF_NONE_MATCH, ApiHeaders.IDEMPOTENCY_KEY, LabSession.KEY_HEADER));
			cors.setExposedHeaders(List.of(HttpHeaders.ETAG, HttpHeaders.LOCATION));
			cors.setAllowCredentials(false);
			cors.setMaxAge(Duration.ofMinutes(10));
			source.registerCorsConfiguration("/**", cors);
		}
		return source;
	}

}
