package br.com.pedimova.order.infrastructure.masterdata;

import java.net.URI;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

import br.com.pedimova.order.domain.exception.CustomerUnavailableException;
import br.com.pedimova.order.domain.exception.ProductsUnavailableException;
import br.com.pedimova.order.domain.exception.RecordsNotTakenException;
import br.com.pedimova.order.domain.model.OrderRecords;
import br.com.pedimova.order.domain.model.OrderRecords.CustomerCopy;
import br.com.pedimova.order.domain.model.OrderRecords.ProductCopy;
import br.com.pedimova.order.domain.service.Masterdata;
import br.com.pedimova.order.infrastructure.masterdata.MasterdataCalls.NoAnswerException;
import io.github.resilience4j.circuitbreaker.CallNotPermittedException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.json.JsonMapper;

import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.MediaType;
import org.springframework.security.oauth2.client.OAuth2AuthorizeRequest;
import org.springframework.security.oauth2.client.OAuth2AuthorizedClient;
import org.springframework.security.oauth2.client.OAuth2AuthorizedClientManager;
import org.springframework.security.oauth2.client.OAuth2AuthorizedClientService;
import org.springframework.security.oauth2.core.OAuth2AuthorizationException;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

/**
 * The masterdata service over HTTP. Marking the records of an order twice is the same as
 * once, so a call without an answer is simply made again (MasterdataCalls). Only a 200
 * with everything that was asked for counts as a yes.
 */
@Component
class HttpMasterdata implements Masterdata {

	private static final String REGISTRATION = "masterdata";

	private static final String THIS_SERVICE = "order-service";

	private static final URI RECORDS_UNAVAILABLE = URI.create("urn:pedimova:problem:records-unavailable");

	private static final Logger logger = LoggerFactory.getLogger(HttpMasterdata.class);

	private final MasterdataCalls calls;

	private final RestClient masterdata;

	private final OAuth2AuthorizedClientManager serviceTokens;

	private final OAuth2AuthorizedClientService clients;

	private final JsonMapper jsonMapper;

	HttpMasterdata(RestClient.Builder builder, MasterdataProperties properties, MasterdataCalls calls,
			OAuth2AuthorizedClientManager serviceTokens, OAuth2AuthorizedClientService clients, JsonMapper jsonMapper) {
		this.masterdata = builder.baseUrl(properties.address().toString()).build();
		this.calls = calls;
		this.serviceTokens = serviceTokens;
		this.clients = clients;
		this.jsonMapper = jsonMapper;
	}

	@Override
	public OrderRecords take(UUID customerId, Set<UUID> productIds) {
		Answer answer;
		try {
			answer = this.calls.make(() -> ask(new Question(customerId, productIds)));
		}
		catch (NoAnswerException | CallNotPermittedException ex) {
			logger.warn("The records of an order were not confirmed: {}", ex.getMessage());
			throw new RecordsNotTakenException(ex);
		}
		try {
			if (HttpStatus.OK.isSameCodeAs(answer.status())) {
				return this.jsonMapper.readValue(answer.body(), Records.class).toOrderRecords(customerId, productIds);
			}
			if (HttpStatus.UNPROCESSABLE_CONTENT.isSameCodeAs(answer.status())) {
				throw this.jsonMapper.readValue(answer.body(), Refusal.class).toException();
			}
		}
		catch (JacksonException | IllegalStateException | NullPointerException ex) {
			// Its message may repeat what was received, such as the name of a customer.
			logger.error("The masterdata service answered {} with something this service does not know: {}",
					answer.status().value(), ex.getClass().getSimpleName());
			throw new RecordsNotTakenException(null);
		}
		// A 400 or a 403 is a mistake between the two services: insisting changes
		// nothing, and the log has to tell.
		logger.error("The masterdata service refused to confirm the records of an order: {}", answer.status().value());
		throw new RecordsNotTakenException(null);
	}

	// One call, which may be made again. The message of a failure goes to the log, and
	// carries nothing of the request.
	private Answer ask(Question question) {
		Answer answer;
		try {
			answer = this.masterdata.post()
				.uri("/internal/order-records")
				.headers((headers) -> headers.setBearerAuth(token()))
				.contentType(MediaType.APPLICATION_JSON)
				.body(question)
				.exchange(
						(request, response) -> new Answer(response.getStatusCode(), response.getBody().readAllBytes()));
		}
		catch (RestClientException | OAuth2AuthorizationException ex) {
			throw new NoAnswerException("no answer (" + ex.getClass().getSimpleName() + ")", ex);
		}
		if (HttpStatus.UNAUTHORIZED.isSameCodeAs(answer.status())) {
			// Keycloak may have new keys: the next call starts with a new token.
			this.clients.removeAuthorizedClient(REGISTRATION, THIS_SERVICE);
			throw new NoAnswerException("the token was refused", null);
		}
		if (answer.status().is5xxServerError()) {
			throw new NoAnswerException("the masterdata service answered " + answer.status().value(), null);
		}
		return answer;
	}

	private String token() {
		OAuth2AuthorizedClient client = this.serviceTokens
			.authorize(OAuth2AuthorizeRequest.withClientRegistrationId(REGISTRATION).principal(THIS_SERVICE).build());
		return client.getAccessToken().getTokenValue();
	}

	private record Question(UUID customerId, Set<UUID> productIds) {
	}

	private record Answer(HttpStatusCode status, byte[] body) {
	}

	/** The 200 of the masterdata service. */
	private record Records(Customer customer, List<Product> products) {

		// What did not come, or came for something else, never gets into an order.
		OrderRecords toOrderRecords(UUID customerId, Set<UUID> productIds) {
			OrderRecords records = new OrderRecords(this.customer.toCopy(),
					this.products.stream()
						.map(Product::toCopy)
						.collect(Collectors.toMap(ProductCopy::id, Function.identity())));
			if (!records.customer().id().equals(customerId) || !records.products().keySet().equals(productIds)) {
				throw new IllegalStateException("These are not the records asked for");
			}
			return records;
		}

	}

	private record Customer(UUID id, String name, String email) {

		CustomerCopy toCopy() {
			return new CustomerCopy(Objects.requireNonNull(this.id), Objects.requireNonNull(this.name),
					Objects.requireNonNull(this.email));
		}

	}

	private record Product(UUID id, String sku, String name, Long priceCents) {

		ProductCopy toCopy() {
			return new ProductCopy(Objects.requireNonNull(this.id), Objects.requireNonNull(this.sku),
					Objects.requireNonNull(this.name), Objects.requireNonNull(this.priceCents));
		}

	}

	/** The 422 of the masterdata service, which says what the order cannot use. */
	private record Refusal(URI type, Boolean customerAvailable, List<UUID> unavailableProducts) {

		RuntimeException toException() {
			if (!RECORDS_UNAVAILABLE.equals(this.type)) {
				return new IllegalStateException("Another refusal");
			}
			return this.customerAvailable ? new ProductsUnavailableException(this.unavailableProducts)
					: new CustomerUnavailableException();
		}

	}

}
