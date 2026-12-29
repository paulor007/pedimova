package br.com.pedimova.ops.core.tracing;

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

	// Docker asks for the health every five seconds, and the programs that simulate the
	// faults of the lab ask for them at each call: nobody follows that.
	@Bean
	ObservationPredicate noTracesOfTheHealthChecks() {
		return (name,
				context) -> !(context instanceof ServerRequestObservationContext request
						&& (request.getCarrier().getRequestURI().startsWith("/actuator/")
								|| request.getCarrier().getRequestURI().startsWith("/lab/")));
	}

}
