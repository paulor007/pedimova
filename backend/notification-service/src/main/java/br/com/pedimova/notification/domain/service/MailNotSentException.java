package br.com.pedimova.notification.domain.service;

/**
 * The mail server did not take an e-mail. The message says what kind of failure it was,
 * and nothing of what the server answered: that often has the address of the customer.
 */
public class MailNotSentException extends RuntimeException {

	public MailNotSentException(String kind) {
		super(kind);
	}

}
