package br.com.pedimova.gateway;

import io.micrometer.common.KeyValue;
import io.micrometer.observation.ObservationFilter;
import io.micrometer.observation.ObservationPredicate;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.server.observation.ServerRequestObservationContext;

/**
 * What the traces, which start here, leave out (ADR 0024), besides what
 * application.properties turns off by name.
 */
@Configuration(proxyBeanMethods = false)
class TracingConfiguration {

	private static final String ADDRESS = "http.url";

	// Docker asks for the health every five seconds: nobody follows that.
	@Bean
	ObservationPredicate noTracesOfTheHealthChecks() {
		return (name, context) -> !(context instanceof ServerRequestObservationContext request
				&& request.getCarrier().getRequestURI().startsWith("/actuator/"));
	}

	// The search of a list may be the name or the document of a customer, and it goes
	// in the address of the call to the service: the traces keep it without what comes
	// after the ?, as the log of nginx does.
	@Bean
	ObservationFilter addressesWithoutTheSearch() {
		return (context) -> {
			KeyValue address = context.getHighCardinalityKeyValue(ADDRESS);
			if (address != null && address.getValue().contains("?")) {
				context.addHighCardinalityKeyValue(
						KeyValue.of(ADDRESS, address.getValue().substring(0, address.getValue().indexOf('?'))));
			}
			return context;
		};
	}

}
