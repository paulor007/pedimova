package br.com.pedimova.payment.infrastructure.provider;

import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;

/**
 * Looks for calls to make again and again, with a pause between the end of a round and
 * the start of the next.
 */
@Configuration(proxyBeanMethods = false)
@EnableScheduling
@ConditionalOnBooleanProperty("pedimova.provider.scheduled")
class ProviderSchedule {

	private final ProviderCalls providerCalls;

	private final LabLanes labLanes;

	ProviderSchedule(ProviderCalls providerCalls, LabLanes labLanes) {
		this.providerCalls = providerCalls;
		this.labLanes = labLanes;
	}

	@Scheduled(fixedDelayString = "${pedimova.provider.pause}")
	void call() {
		this.providerCalls.makeWaiting(null);
	}

	@Scheduled(fixedDelayString = "${pedimova.provider.pause}")
	void callForTheLab() {
		this.labLanes.start();
	}

}
