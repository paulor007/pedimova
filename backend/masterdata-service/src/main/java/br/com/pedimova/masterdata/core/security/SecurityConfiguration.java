package br.com.pedimova.masterdata.core.security;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Objects;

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
import org.springframework.security.oauth2.core.OAuth2TokenValidator;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtClaimNames;
import org.springframework.security.oauth2.jwt.JwtClaimValidator;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationConverter;
import org.springframework.security.oauth2.server.resource.web.authentication.BearerTokenAuthenticationFilter;
import org.springframework.security.web.SecurityFilterChain;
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

	@Bean
	SecurityFilterChain apiSecurity(HttpSecurity http, SecurityProblems problems, SecurityProperties properties,
			@Value("${spring.security.oauth2.resourceserver.jwt.issuer-uri:}") String issuer,
			@Value("${spring.security.oauth2.resourceserver.jwt.jwk-set-uri:}") String keys) throws Exception {
		if (properties.requireHttps()) {
			requireHttps("spring.security.oauth2.resourceserver.jwt.issuer-uri", issuer);
			requireHttps("spring.security.oauth2.resourceserver.jwt.jwk-set-uri", keys);
			http.redirectToHttps(Customizer.withDefaults());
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

	/**
	 * A token without an expiry would never expire: the validity check of Spring Security
	 * passes it, so it is refused here. Keycloak gives every token one. Spring Boot adds
	 * this check to those of the signature, the issuer, the audience and the dates.
	 */
	@Bean
	OAuth2TokenValidator<Jwt> expiryRequired() {
		return new JwtClaimValidator<Instant>(JwtClaimNames.EXP, Objects::nonNull);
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
