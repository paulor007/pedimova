package br.com.pedimova.notification.core.tracing;

import io.micrometer.observation.ObservationPredicate;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.server.observation.ServerRequestObservationContext;

/**
 * What the traces of this service leave out (ADR 0024), besides what
 * application.properties turns off by name.
 */
@Configuration(proxyBeanMethods = false)
class TracingConfiguration {

	// Docker asks for the health every five seconds: nobody follows that.
	@Bean
	ObservationPredicate noTracesOfTheHealthChecks() {
		return (name, context) -> !(context instanceof ServerRequestObservationContext request
				&& request.getCarrier().getRequestURI().startsWith("/actuator/"));
	}

}
