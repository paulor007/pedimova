package br.com.pedimova.inventory.infrastructure.messaging;

import java.sql.SQLException;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import org.springframework.amqp.AmqpRejectAndDontRequeueException;
import org.springframework.amqp.ImmediateRequeueAmqpException;
import org.springframework.amqp.core.Message;
import org.springframework.amqp.rabbit.retry.MessageRecoverer;
import org.springframework.boot.rabbitmq.autoconfigure.RabbitListenerRetrySettingsCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.NestedExceptionUtils;
import org.springframework.dao.NonTransientDataAccessResourceException;
import org.springframework.dao.RecoverableDataAccessException;
import org.springframework.dao.TransientDataAccessException;
import org.springframework.transaction.CannotCreateTransactionException;

/**
 * What to do with a message that failed. What time solves, such as the database out of
 * reach, is tried again, with longer and longer pauses, for as long as it takes. Anything
 * else would fail forever and hold the ones behind it: it goes at once to the dead letter
 * queue, inventory.products.dlq, where nothing is lost.
 */
@Configuration(proxyBeanMethods = false)
class FailedMessages {

	private static final Logger logger = LoggerFactory.getLogger(FailedMessages.class);

	@Bean
	RabbitListenerRetrySettingsCustomizer retryOnlyWhatTimeSolves() {
		return (settings) -> settings.setExceptionPredicate(FailedMessages::isSolvedByTime);
	}

	@Bean
	MessageRecoverer afterTheLastTry() {
		return (message, failure) -> {
			String cause = NestedExceptionUtils.getMostSpecificCause(failure).getClass().getSimpleName();
			if (isSolvedByTime(failure)) {
				logger.warn("The message {} goes back to its queue: {}", idOf(message), cause);
				throw new ImmediateRequeueAmqpException(cause);
			}
			logger.error("The message {} goes to the dead letter queue: {}", idOf(message), cause);
			throw new AmqpRejectAndDontRequeueException(cause);
		};
	}

	private static boolean isSolvedByTime(Throwable failure) {
		for (Throwable cause = failure; cause != null; cause = cause.getCause()) {
			if (cause instanceof TransientDataAccessException || cause instanceof RecoverableDataAccessException
					|| cause instanceof NonTransientDataAccessResourceException
					|| cause instanceof CannotCreateTransactionException || isLostConnection(cause)) {
				return true;
			}
		}
		return false;
	}

	// A connection lost in the commit comes without a translation of Spring: class
	// 08 of the SQLSTATE codes, or 57P when the database is being shut down.
	private static boolean isLostConnection(Throwable cause) {
		return cause instanceof SQLException failure && failure.getSQLState() != null
				&& (failure.getSQLState().startsWith("08") || failure.getSQLState().startsWith("57P"));
	}

	private static String idOf(Message message) {
		return message.getMessageProperties().getMessageId();
	}

}
