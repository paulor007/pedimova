package br.com.pedimova.notification.domain.service;

/**
 * Every attempt at an e-mail failed (RN18). Its message is set aside, where a person can
 * send it again once the cause is solved.
 */
public class NotificationGivenUpException extends RuntimeException {

	NotificationGivenUpException(int attempts) {
		super("Given up after " + attempts + " attempts");
	}

}
