package br.com.pedimova.notification.infrastructure.mail;

import java.nio.charset.StandardCharsets;

import br.com.pedimova.notification.domain.model.OrderNews;
import br.com.pedimova.notification.domain.service.CustomerMail;
import br.com.pedimova.notification.domain.service.MailNotSentException;
import br.com.pedimova.notification.domain.service.NotificationProperties;
import jakarta.mail.MessagingException;
import jakarta.mail.internet.MimeMessage;

import org.springframework.core.NestedExceptionUtils;
import org.springframework.mail.MailException;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.stereotype.Component;

/**
 * The e-mails, by SMTP. In development the server is Mailpit, which keeps them to be read
 * on a page and delivers none (ADR 0028).
 */
@Component
class SmtpCustomerMail implements CustomerMail {

	private final JavaMailSender mailSender;

	private final String sender;

	private final LabFaults labFaults;

	SmtpCustomerMail(JavaMailSender mailSender, NotificationProperties properties, LabFaults labFaults) {
		this.mailSender = mailSender;
		this.labFaults = labFaults;
		this.sender = properties.sender();
	}

	@Override
	public void send(OrderNews news) {
		if (this.labFaults.mailFails()) {
			throw new MailNotSentException("SimulatedFault");
		}
		try {
			this.mailSender.send(message(news));
		}
		catch (MailException | MessagingException ex) {
			throw new MailNotSentException(NestedExceptionUtils.getMostSpecificCause(ex).getClass().getSimpleName());
		}
	}

	private MimeMessage message(OrderNews news) throws MessagingException {
		OrderMail mail = OrderMail.about(news);
		MimeMessage message = this.mailSender.createMimeMessage();
		MimeMessageHelper helper = new MimeMessageHelper(message, true, StandardCharsets.UTF_8.name());
		helper.setFrom(this.sender);
		helper.setTo(news.customerEmail());
		helper.setSubject(mail.subject());
		helper.setText(mail.text(), mail.html());
		// The same in every attempt: a mail program that gets the e-mail twice can tell.
		message.setHeader("Message-ID", "<" + news.eventId() + this.sender.substring(this.sender.indexOf('@')) + ">");
		// So that no one's automatic reply answers it (RFC 3834).
		message.setHeader("Auto-Submitted", "auto-generated");
		return message;
	}

}
