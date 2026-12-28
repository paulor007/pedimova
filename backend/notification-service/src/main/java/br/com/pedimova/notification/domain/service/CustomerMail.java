package br.com.pedimova.notification.domain.service;

import br.com.pedimova.notification.domain.model.OrderNews;

/**
 * Tells the customer of an order by e-mail.
 */
public interface CustomerMail {

	/**
	 * Hands the e-mail to the mail server.
	 * @throws MailNotSentException when the server did not take it, whatever the reason
	 */
	void send(OrderNews news);

}
