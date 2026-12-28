package br.com.pedimova.provider;

import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;

/**
 * Sends what waits, again and again.
 */
@Configuration(proxyBeanMethods = false)
@EnableScheduling
@ConditionalOnBooleanProperty("pedimova.provider.webhook.scheduled")
class ConfirmationSchedule {

	private final Confirmations confirmations;

	ConfirmationSchedule(Confirmations confirmations) {
		this.confirmations = confirmations;
	}

	@Scheduled(fixedDelayString = "${pedimova.provider.webhook.pause}")
	void send() {
		this.confirmations.sendWaiting();
	}

}
