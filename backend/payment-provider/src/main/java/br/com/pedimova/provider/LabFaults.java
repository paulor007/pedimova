package br.com.pedimova.provider;

import java.net.URI;
import java.net.http.HttpClient;
import java.time.Duration;
import java.util.List;
import java.util.regex.Pattern;

import io.opentelemetry.api.baggage.Baggage;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

/**
 * What the session of the lab that a call belongs to chose to break here (RN27, ADR
 * 0035). A call without a session, which is every call of the shop, asks nobody anything
 * and has no fault. The same happens when the ops service does not answer: the lab breaks
 * something only while it is there to mend it.
 */
@Component
class LabFaults {

	static final String SLOW = "PROVIDER_SLOW";

	static final String DOWN = "PROVIDER_DOWN";

	static final String CARDS_REFUSED = "CARDS_REFUSED";

	private static final Logger logger = LoggerFactory.getLogger(LabFaults.class);

	private static final Pattern CODE = Pattern.compile("lab-[a-z2-7]{16}");

	// Less than who charges waits for an answer.
	private static final Duration TIME_LIMIT = Duration.ofSeconds(1);

	private final URI address;

	private final RestClient restClient;

	LabFaults(ProviderProperties properties) {
		this.address = properties.lab();
		JdkClientHttpRequestFactory requests = new JdkClientHttpRequestFactory(HttpClient.newBuilder()
			.version(HttpClient.Version.HTTP_1_1)
			.connectTimeout(TIME_LIMIT)
			.followRedirects(HttpClient.Redirect.NEVER)
			.build());
		requests.setReadTimeout(TIME_LIMIT);
		// Out of the traces: it is no part of the charge.
		this.restClient = RestClient.builder().requestFactory(requests).build();
	}

	/** The faults of the current call, by their names. */
	List<String> now() {
		// The payment service says whose charge it is, as the gateway told it.
		String session = Baggage.current().getEntryValue("pedimova.lab");
		if (session == null || !CODE.matcher(session).matches()) {
			return List.of();
		}
		try {
			Answer answer = this.restClient.get()
				.uri(this.address.resolve("/lab/faults/" + session))
				.retrieve()
				.body(Answer.class);
			return (answer != null && answer.faults() != null) ? answer.faults() : List.of();
		}
		catch (RestClientException ex) {
			logger.warn("The lab did not say its faults: {}", ex.getClass().getSimpleName());
			return List.of();
		}
	}

	private record Answer(List<String> faults) {

	}

}
