package br.com.pedimova.notification.core.tracing;

import io.micrometer.observation.ObservationPredicate;

import org.springframework.amqp.rabbit.support.micrometer.RabbitMessageSenderContext;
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

	// What the trail of the events is told (ADR 0032) is no step of an order: each
	// event would have a few more lines in its trace.
	@Bean
	ObservationPredicate noTracesOfWhatTheTrailIsTold() {
		return (name, context) -> !(context instanceof RabbitMessageSenderContext message
				&& message.getDestination().startsWith("pedimova.audit"));
	}

}
