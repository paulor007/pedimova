package br.com.pedimova.inventory.infrastructure.masterdata;

import java.util.UUID;

import br.com.pedimova.inventory.domain.exception.StockItemNotFoundException;
import br.com.pedimova.inventory.domain.exception.UseNotRegisteredException;
import br.com.pedimova.inventory.domain.service.ProductUse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.security.oauth2.client.OAuth2AuthorizeRequest;
import org.springframework.security.oauth2.client.OAuth2AuthorizedClient;
import org.springframework.security.oauth2.client.OAuth2AuthorizedClientManager;
import org.springframework.security.oauth2.client.OAuth2AuthorizedClientService;
import org.springframework.security.oauth2.core.OAuth2AuthorizationException;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

/**
 * Registers the use of a product in the masterdata service, over HTTP (RN17). Only its
 * 204 counts as a yes: any other answer, or none, leaves the stock as it was.
 */
@Component
class MasterdataProductUse implements ProductUse {

	private static final String REGISTRATION = "masterdata";

	private static final String THIS_SERVICE = "inventory-service";

	private static final Logger logger = LoggerFactory.getLogger(MasterdataProductUse.class);

	private final RestClient masterdata;

	private final OAuth2AuthorizedClientManager serviceTokens;

	private final OAuth2AuthorizedClientService clients;

	MasterdataProductUse(RestClient.Builder builder, MasterdataProperties properties,
			OAuth2AuthorizedClientManager serviceTokens, OAuth2AuthorizedClientService clients) {
		this.masterdata = builder.baseUrl(properties.address().toString()).build();
		this.serviceTokens = serviceTokens;
		this.clients = clients;
	}

	@Override
	public void register(UUID productId) {
		HttpStatusCode answer;
		try {
			answer = this.masterdata.put()
				.uri("/internal/products/{id}/use", productId)
				.headers((headers) -> headers.setBearerAuth(token()))
				.exchange((request, response) -> response.getStatusCode());
		}
		catch (RestClientException | OAuth2AuthorizationException ex) {
			logger.warn("The use of a product was not registered: {}", ex.getClass().getSimpleName());
			throw new UseNotRegisteredException(ex);
		}
		if (HttpStatus.NOT_FOUND.isSameCodeAs(answer)) {
			throw new StockItemNotFoundException(productId);
		}
		if (HttpStatus.UNAUTHORIZED.isSameCodeAs(answer)) {
			// Keycloak may have new keys: the next try starts with a new token.
			this.clients.removeAuthorizedClient(REGISTRATION, THIS_SERVICE);
		}
		if (!HttpStatus.NO_CONTENT.isSameCodeAs(answer)) {
			logger.warn("The use of a product was not registered: the masterdata service answered {}", answer.value());
			throw new UseNotRegisteredException(null);
		}
	}

	private String token() {
		OAuth2AuthorizedClient client = this.serviceTokens
			.authorize(OAuth2AuthorizeRequest.withClientRegistrationId(REGISTRATION).principal(THIS_SERVICE).build());
		return client.getAccessToken().getTokenValue();
	}

}
