package br.com.pedimova.notification.infrastructure.messaging;

import java.sql.SQLException;

import br.com.pedimova.notification.domain.service.NotificationGivenUpException;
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
 * queue, which has the name of its queue and .dlq at the end, where nothing is lost.
 */
@Configuration(proxyBeanMethods = false)
class FailedMessages {

	private static final Logger logger = LoggerFactory.getLogger(FailedMessages.class);

	@Bean
	RabbitListenerRetrySettingsCustomizer retryOnlyWhatTimeSolves() {
		return (settings) -> settings.setExceptionPredicate(FailedMessages::isSolvedByTime);
	}

	@Bean
	MessageRecoverer afterTheLastTry(Receipts receipts) {
		return (message, failure) -> {
			String cause = NestedExceptionUtils.getMostSpecificCause(failure).getClass().getSimpleName();
			if (isSolvedByTime(failure)) {
				logger.warn("The message {} goes back to its queue: {}", idOf(message), cause);
				receipts.goesBack(message, cause);
				throw new ImmediateRequeueAmqpException(cause);
			}
			logger.error("The message {} goes to the dead letter queue: {}", idOf(message), cause);
			receipts.isDead(message, attemptsIn(failure), cause);
			throw new AmqpRejectAndDontRequeueException(cause);
		};
	}

	private static Integer attemptsIn(Throwable failure) {
		return (NestedExceptionUtils.getMostSpecificCause(failure) instanceof NotificationGivenUpException givenUp)
				? givenUp.getAttempts() : null;
	}

	private static boolean isSolvedByTime(Throwable failure) {
		for (Throwable cause = failure; cause != null; cause = cause.getCause()) {
			if (cause instanceof TransientDataAccessException || cause instanceof RecoverableDataAccessException
					|| cause instanceof NonTransientDataAccessResourceException
					|| cause instanceof CannotCreateTransactionException || cause instanceof RetryNotKeptException
					|| cause instanceof ReceiptNotKeptException || isLostConnection(cause)) {
				return true;
			}
		}
		return false;
	}

	// A connection lost in the commit comes without a translation of Spring: class
	// 08 of the SQLSTATE codes, or 57P when the database is being shut down. One lost
	// halfway fails the rollback too, and that failure hides the first: it is from the
	// connection pool, which closed the connection, and has no code at all. What the
	// database itself refuses always has one.
	private static boolean isLostConnection(Throwable cause) {
		if (!(cause instanceof SQLException failure)) {
			return false;
		}
		String state = failure.getSQLState();
		return state == null || state.startsWith("08") || state.startsWith("57P");
	}

	private static String idOf(Message message) {
		return message.getMessageProperties().getMessageId();
	}

}
