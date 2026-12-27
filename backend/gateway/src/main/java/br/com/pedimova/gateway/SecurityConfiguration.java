package br.com.pedimova.gateway;

import java.time.Duration;

import tools.jackson.databind.json.JsonMapper;

import org.springframework.boot.security.oauth2.server.resource.autoconfigure.JwkSetUriJwtDecoderBuilderCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.ObjectPostProcessor;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.oauth2.jwt.JwtTimestampValidator;
import org.springframework.security.oauth2.server.resource.web.authentication.BearerTokenAuthenticationFilter;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.web.client.RestTemplate;

/**
 * No call gets past the gateway without an access token of the identity provider: signed
 * by its keys, from its issuer, for a service of the platform and still valid (ADR 0019).
 *
 * <p>
 * The token then goes on to the service as it came, and the service checks it again:
 * whoever reaches a service by another way finds the same lock. What the profile of the
 * account may do is a rule of each service, and the gateway does not repeat it.
 */
@Configuration(proxyBeanMethods = false)
class SecurityConfiguration {

	/**
	 * How far apart the clocks of the provider and of the gateway may be. Each service
	 * tolerates the same.
	 */
	static final Duration CLOCK_TOLERANCE = Duration.ofSeconds(15);

	@Bean
	SecurityFilterChain apiSecurity(HttpSecurity http, JsonMapper json) throws Exception {
		SecurityProblems problems = new SecurityProblems(json);
		http.csrf(AbstractHttpConfigurer::disable)
			.logout(AbstractHttpConfigurer::disable)
			.sessionManagement((session) -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
			.authorizeHttpRequests((requests) -> requests.requestMatchers("/error")
				.permitAll()
				.requestMatchers(HttpMethod.GET, "/actuator/health", "/actuator/health/**")
				.permitAll()
				.anyRequest()
				.authenticated())
			.oauth2ResourceServer((server) -> server.jwt(Customizer.withDefaults())
				.authenticationEntryPoint(problems)
				.withObjectPostProcessor(new ObjectPostProcessor<BearerTokenAuthenticationFilter>() {
					@Override
					public <O extends BearerTokenAuthenticationFilter> O postProcess(O filter) {
						filter.setAuthenticationFailureHandler(problems);
						return filter;
					}
				}))
			.exceptionHandling((exceptions) -> exceptions.authenticationEntryPoint(problems));
		return http.build();
	}

	/**
	 * The dates of a token. One without an expiry would never expire, so it is refused.
	 * Spring Boot adds this check to those of the signature, the issuer and the audience.
	 */
	@Bean
	JwtTimestampValidator validity() {
		JwtTimestampValidator validity = new JwtTimestampValidator(CLOCK_TOLERANCE);
		validity.setAllowEmptyExpiryClaim(false);
		return validity;
	}

	/**
	 * The keys of the provider are read within the time of the screens, which give up
	 * after 15 seconds; the default would wait for 30.
	 */
	@Bean
	@SuppressWarnings("removal") // Spring Security still takes nothing else here
	JwkSetUriJwtDecoderBuilderCustomizer keysWithoutALongWait() {
		SimpleClientHttpRequestFactory requests = new SimpleClientHttpRequestFactory();
		requests.setConnectTimeout(Duration.ofSeconds(2));
		requests.setReadTimeout(Duration.ofSeconds(3));
		return (builder) -> builder.restOperations(new RestTemplate(requests));
	}

}
