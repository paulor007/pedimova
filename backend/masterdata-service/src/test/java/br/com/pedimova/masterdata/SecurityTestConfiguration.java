package br.com.pedimova.masterdata;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

import br.com.pedimova.masterdata.core.security.AccessProfile;

import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.MockMvcBuilderCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.http.HttpHeaders;
import org.springframework.test.context.DynamicPropertyRegistrar;

/*
 * The service checks tokens against TestIdentityProvider instead of the Keycloak of
 * compose.yaml, with the same decoder and the same checks.
 *
 * The tests of products and customers are about products and customers, so the MockMvc
 * of their context sends, unless a request says otherwise, the token of an account with
 * the ADMIN profile, the one that may do everything there. What each profile may do,
 * and what happens without a token, is the subject of the tests in core.security, which
 * make requests without this default.
 */
@TestConfiguration(proxyBeanMethods = false)
public class SecurityTestConfiguration {

	@Bean
	DynamicPropertyRegistrar testIdentityProvider() {
		return (registry) -> {
			registry.add("spring.security.oauth2.resourceserver.jwt.issuer-uri", TestIdentityProvider::issuer);
			registry.add("spring.security.oauth2.resourceserver.jwt.jwk-set-uri", TestIdentityProvider::jwkSetUri);
		};
	}

	@Bean
	MockMvcBuilderCustomizer asAnAdministrator() {
		String token = TestIdentityProvider.tokenFor(AccessProfile.ADMIN);
		return (builder) -> builder.defaultRequest(get("/").header(HttpHeaders.AUTHORIZATION, "Bearer " + token));
	}

}
