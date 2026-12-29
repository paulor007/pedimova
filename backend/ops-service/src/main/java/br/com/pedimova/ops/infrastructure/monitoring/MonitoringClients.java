package br.com.pedimova.ops.infrastructure.monitoring;

import java.net.http.HttpClient;
import java.time.Duration;

import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.RestClient;

/**
 * How this service asks the others how they are. The questions stay out of the traces: a
 * screen that is open asks every few seconds, and would bury the orders.
 */
@Configuration(proxyBeanMethods = false)
@EnableConfigurationProperties(MonitoringProperties.class)
class MonitoringClients {

	/** One that takes longer than this is out, whatever it says afterwards. */
	static final Duration TIME_LIMIT = Duration.ofSeconds(2);

	@Bean
	RestClient monitoringClient() {
		JdkClientHttpRequestFactory requests = new JdkClientHttpRequestFactory(HttpClient.newBuilder()
			.version(HttpClient.Version.HTTP_1_1)
			.connectTimeout(TIME_LIMIT)
			.followRedirects(HttpClient.Redirect.NEVER)
			.build());
		requests.setReadTimeout(TIME_LIMIT);
		return RestClient.builder().requestFactory(requests).build();
	}

}
