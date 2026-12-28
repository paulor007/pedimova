package br.com.pedimova.masterdata.infrastructure.messaging;

import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;

/**
 * Publishes what waits in the outbox again and again, with a pause between the end of a
 * round and the start of the next.
 */
@Configuration(proxyBeanMethods = false)
@EnableScheduling
@ConditionalOnBooleanProperty("pedimova.outbox.scheduled")
class OutboxSchedule {

	private final OutboxPublisher outboxPublisher;

	OutboxSchedule(OutboxPublisher outboxPublisher) {
		this.outboxPublisher = outboxPublisher;
	}

	@Scheduled(fixedDelayString = "${pedimova.outbox.pause}")
	void publish() {
		this.outboxPublisher.publishWaiting();
	}

}
