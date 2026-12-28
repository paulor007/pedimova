package br.com.pedimova.notification.infrastructure.mail;

import java.util.stream.Stream;

import br.com.pedimova.notification.OrderNewsExamples;
import br.com.pedimova.notification.domain.model.CancellationReason;
import br.com.pedimova.notification.domain.model.OrderNews;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.MethodSource;

import static org.assertj.core.api.Assertions.assertThat;

/*
 * What each e-mail says (RF24).
 */
class OrderMailTests {

	static Stream<Arguments> mails() {
		return Stream.of(
				Arguments.of(OrderNewsExamples.paid(), "Pedido 1042 confirmado",
						"Recebemos o pagamento do seu pedido 1042, no valor de R$\u00a01.328,80."),
				Arguments.of(OrderNewsExamples.shipped("BR123-X"), "Pedido 1042 enviado",
						"Código de rastreio: BR123-X"),
				Arguments.of(OrderNewsExamples.shipped(null), "Pedido 1042 enviado",
						"Este envio não tem código de rastreio."),
				Arguments.of(OrderNewsExamples.delivered(), "Pedido 1042 entregue", "Seu pedido 1042 foi entregue."),
				Arguments.of(OrderNewsExamples.cancelled(CancellationReason.USER_REQUEST, true),
						"Pedido 1042 cancelado", "O valor de R$\u00a01.328,80 será devolvido por inteiro."));
	}

	@ParameterizedTest(name = "{1}")
	@MethodSource("mails")
	void saysWhatHappened(OrderNews news, String subject, String words) {
		OrderMail mail = OrderMail.about(news);

		assertThat(mail.subject()).isEqualTo(subject);
		assertThat(mail.text()).startsWith("Olá, Ana Lima.\n\n").contains(words);
		assertThat(mail.html()).contains(words);
	}

	// The money of an order that was not paid may still be on its way.
	@ParameterizedTest
	@CsvSource({ "INSUFFICIENT_STOCK, não há mais unidades, Nada foi cobrado.",
			"PAYMENT_DECLINED, não foi aprovado, Nada foi cobrado.",
			"PAYMENT_EXPIRED, não foi feito no prazo, Se algum pagamento já foi feito",
			"PROVIDER_UNAVAILABLE, não foi possível fazer a cobrança, Se algum pagamento já foi feito",
			"USER_REQUEST, foi cancelado., Se algum pagamento já foi feito" })
	void saysWhyTheOrderWasCancelledAndWhatHappensToTheMoney(CancellationReason reason, String cause, String money) {
		assertThat(OrderMail.about(OrderNewsExamples.cancelled(reason, false)).text()).contains(cause).contains(money);
	}

	// In the time of the customer: 01h30 in UTC is still the day before in Brazil.
	@Test
	void saysWhenItHappenedAndThatItIsADemonstration() {
		assertThat(OrderMail.about(OrderNewsExamples.paid()).text())
			.contains("Situação do pedido em 28/12/2026 às 22:30.")
			.contains("nenhuma compra, cobrança ou entrega é de verdade");
	}

	// The name is what someone typed in the register of customers.
	@Test
	void neverTakesTheNameForHtml() {
		OrderMail mail = OrderMail.about(OrderNewsExamples.paidBy("<img src=x onerror=alert(1)> & \"Cia\""));

		assertThat(mail.html()).doesNotContain("<img")
			.contains("&lt;img src=x onerror=alert(1)&gt; &amp; &quot;Cia&quot;");
		assertThat(mail.text()).contains("<img src=x onerror=alert(1)> & \"Cia\"");
	}

	// Accents stay as they are: the message is in UTF-8.
	@Test
	void keepsTheAccentsInHtml() {
		assertThat(OrderMail.about(OrderNewsExamples.paidBy("João Araújo")).html()).contains("Olá, João Araújo.");
	}

}
