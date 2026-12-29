package br.com.pedimova.payment.infrastructure.provider;

import java.time.Instant;
import java.util.Objects;
import java.util.UUID;
import java.util.function.Function;

import br.com.pedimova.payment.domain.exception.NotWaitingForPaymentException;
import br.com.pedimova.payment.domain.exception.ProviderNotAnsweringException;
import br.com.pedimova.payment.domain.model.PaymentMethod;
import br.com.pedimova.payment.domain.model.ProviderAttempt;
import br.com.pedimova.payment.domain.model.ProviderCall;
import br.com.pedimova.payment.domain.model.ProviderCharge;
import br.com.pedimova.payment.domain.model.SimulatedAct;
import br.com.pedimova.payment.domain.service.PaymentProperties;
import br.com.pedimova.payment.domain.service.Provider;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.json.JsonMapper;

import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

/**
 * The provider over HTTP. The id of the payment is the reference of its charge there, so
 * a call without an answer is simply made again. Only a 200 that says everything about
 * the charge counts as an answer.
 */
@Component
@EnableConfigurationProperties({ ProviderProperties.class, PaymentProperties.class })
class HttpProvider implements Provider {

	private final ProviderCircuits circuits;

	private final RestClient provider;

	private final JsonMapper jsonMapper;

	private final PaymentProperties payments;

	HttpProvider(RestClient.Builder builder, ProviderProperties properties, PaymentProperties payments,
			ProviderCircuits circuits, JsonMapper jsonMapper) {
		this.provider = builder.baseUrl(properties.address().toString())
			.defaultHeaders((headers) -> headers.setBearerAuth(properties.apiKey()))
			.build();
		this.payments = payments;
		this.circuits = circuits;
		this.jsonMapper = jsonMapper;
	}

	@Override
	public ProviderCharge make(ProviderCall call) {
		UUID id = call.paymentId();
		return switch (call.step()) {
			case CHARGE -> ask(call,
					(client) -> client.put()
						.uri("/charges/{id}", id)
						.contentType(MediaType.APPLICATION_JSON)
						.body(new Request(call.method(), call.amountCents(), call.cardToken(), validityOf(call))));
			case CLOSE -> ask(call, (client) -> client.put().uri("/charges/{id}/cancellation", id));
			case REFUND -> ask(call, (client) -> client.put().uri("/charges/{id}/refund", id));
		};
	}

	// The customer has nothing to do with the circuit, which is about the calls of this
	// service: an open one does not stop them, and what they do does not count in it.
	@Override
	public void play(UUID paymentId, SimulatedAct act) {
		Answer answer = send((client) -> switch (act) {
			case PAY,
					REFUSE ->
				client.post()
					.uri("/simulation/charges/{id}/payment", paymentId)
					.contentType(MediaType.APPLICATION_JSON)
					.body(new Simulation(act == SimulatedAct.PAY));
			case CONFIRM_AGAIN -> client.post().uri("/simulation/charges/{id}/confirmation", paymentId);
		});
		if (HttpStatus.CONFLICT.isSameCodeAs(answer.status()) || HttpStatus.NOT_FOUND.isSameCodeAs(answer.status())) {
			throw new NotWaitingForPaymentException(paymentId);
		}
		requireOk(answer);
	}

	private ProviderCharge ask(ProviderCall call, Function<RestClient, RestClient.RequestHeadersSpec<?>> request) {
		Answer answer = this.circuits.of(call.labSession()).make(() -> send(request));
		requireOk(answer);
		try {
			return this.jsonMapper.readValue(answer.body(), Charge.class).toProviderCharge(call.paymentId());
		}
		catch (JacksonException | IllegalStateException | NullPointerException ex) {
			throw new ProviderNotAnsweringException(ProviderAttempt.Outcome.FAILED,
					"it said something this service does not know (" + ex.getClass().getSimpleName() + ")");
		}
	}

	private Answer send(Function<RestClient, RestClient.RequestHeadersSpec<?>> request) {
		Answer answer;
		try {
			answer = request.apply(this.provider)
				.exchange((sent, response) -> new Answer(response.getStatusCode(), response.getBody().readAllBytes()));
		}
		catch (RestClientException ex) {
			throw new ProviderNotAnsweringException(ProviderAttempt.Outcome.TIMED_OUT, ex.getClass().getSimpleName());
		}
		if (answer.status().is5xxServerError()) {
			throw refused(answer);
		}
		return answer;
	}

	// A 401 or a 422 is a mistake between the two sides. Calling again changes
	// nothing until someone solves it, which the log asks for; it does not say that
	// the provider is out, and does not open the circuit.
	private static void requireOk(Answer answer) {
		if (!HttpStatus.OK.isSameCodeAs(answer.status())) {
			throw refused(answer);
		}
	}

	private static ProviderNotAnsweringException refused(Answer answer) {
		return new ProviderNotAnsweringException(ProviderAttempt.Outcome.FAILED,
				"it answered " + answer.status().value());
	}

	private Long validityOf(ProviderCall call) {
		if (call.method() != PaymentMethod.PIX) {
			return null;
		}
		return ((call.labSession() != null) ? this.payments.labPixValidity() : this.payments.pixValidity()).toSeconds();
	}

	private record Request(PaymentMethod method, long amountCents, String cardToken, Long validitySeconds) {
	}

	private record Simulation(boolean approved) {
	}

	private record Answer(HttpStatusCode status, byte[] body) {
	}

	/** The charge as the provider writes it. */
	private record Charge(UUID reference, String id, ProviderCharge.State status, String pixCode, Instant expiresAt,
			String cardLastDigits, String transactionId) {

		// An answer about another charge, or about half of one, never gets in.
		ProviderCharge toProviderCharge(UUID paymentId) {
			if (!paymentId.equals(this.reference)) {
				throw new IllegalStateException("Another charge");
			}
			Objects.requireNonNull(this.status);
			if (this.status != ProviderCharge.State.CANCELLED) {
				Objects.requireNonNull(this.id);
			}
			if (this.status == ProviderCharge.State.PENDING) {
				Objects.requireNonNull(this.pixCode);
				Objects.requireNonNull(this.expiresAt);
			}
			if (this.status == ProviderCharge.State.PAID || this.status == ProviderCharge.State.DECLINED) {
				Objects.requireNonNull(this.transactionId);
			}
			return new ProviderCharge(this.status, this.id, this.pixCode, this.expiresAt, this.cardLastDigits,
					this.transactionId);
		}

	}

}
