package br.com.pedimova.notification.infrastructure.mail;

import java.net.URI;
import java.net.http.HttpClient;
import java.time.Duration;
import java.util.List;

import br.com.pedimova.notification.core.tracing.LabSession;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

/**
 * Whether the session of the lab that an order belongs to chose that no e-mail goes out
 * (RN27, ADR 0035). An order without a session, which is every order of the shop, asks
 * nobody anything. When the ops service does not answer there is no fault: the lab breaks
 * something only while it is there to mend it.
 */
@Component
class LabFaults {

	private static final Logger logger = LoggerFactory.getLogger(LabFaults.class);

	private static final Duration TIME_LIMIT = Duration.ofSeconds(1);

	private final URI address;

	private final RestClient restClient;

	LabFaults(@Value("${pedimova.notifications.lab}") URI address) {
		this.address = address;
		JdkClientHttpRequestFactory requests = new JdkClientHttpRequestFactory(HttpClient.newBuilder()
			.version(HttpClient.Version.HTTP_1_1)
			.connectTimeout(TIME_LIMIT)
			.followRedirects(HttpClient.Redirect.NEVER)
			.build());
		requests.setReadTimeout(TIME_LIMIT);
		// Out of the traces: it is no part of the news.
		this.restClient = RestClient.builder().requestFactory(requests).build();
	}

	boolean mailFails() {
		String session = LabSession.current();
		if (session == null) {
			return false;
		}
		try {
			Answer answer = this.restClient.get()
				.uri(this.address.resolve("/lab/faults/" + session))
				.retrieve()
				.body(Answer.class);
			return answer != null && answer.faults() != null && answer.faults().contains("MAIL_FAILING");
		}
		catch (RestClientException ex) {
			logger.warn("The lab did not say its faults: {}", ex.getClass().getSimpleName());
			return false;
		}
	}

	private record Answer(List<String> faults) {

	}

}
