package br.com.pedimova.notification.infrastructure.mail;

import java.math.BigDecimal;
import java.text.NumberFormat;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Locale;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import br.com.pedimova.notification.domain.model.OrderNews;

import org.springframework.web.util.HtmlUtils;

/**
 * The words of an e-mail, in the language of the customers. It says when the news
 * happened, because an e-mail that had to be tried again may arrive after a newer one.
 *
 * @param subject only the number of the order and what happened: it shows on the screen
 * of a locked phone
 */
record OrderMail(String subject, List<String> paragraphs, String footer) {

	private static final Locale BRAZIL = Locale.of("pt", "BR");

	private static final DateTimeFormatter MOMENT = DateTimeFormatter.ofPattern("dd/MM/yyyy 'às' HH:mm", BRAZIL)
		.withZone(ZoneId.of("America/Sao_Paulo"));

	static OrderMail about(OrderNews news) {
		String order = "pedido " + news.orderNumber();
		String situation = switch (news.kind()) {
			case ORDER_PAID -> "confirmado";
			case ORDER_SHIPPED -> "enviado";
			case ORDER_DELIVERED -> "entregue";
			case ORDER_CANCELLED -> "cancelado";
		};
		List<String> paragraphs = switch (news.kind()) {
			case ORDER_PAID -> List.of("Recebemos o pagamento do seu " + order + ", no valor de "
					+ money(news.totalCents()) + ". Agora ele segue para a separação.");
			case ORDER_SHIPPED -> List.of("Seu " + order + " foi enviado.", (news.trackingCode() != null)
					? "Código de rastreio: " + news.trackingCode() : "Este envio não tem código de rastreio.");
			case ORDER_DELIVERED -> List.of("Seu " + order + " foi entregue. Obrigado pela compra!");
			case ORDER_CANCELLED -> List.of("Seu " + order + " foi cancelado" + causeOf(news) + ".", moneyOf(news));
		};
		return new OrderMail("Pedido " + news.orderNumber() + " " + situation, greeted(news, paragraphs),
				"Situação do pedido em " + MOMENT.format(news.occurredAt())
						+ ". A Pedimova é uma demonstração: nenhuma compra, cobrança ou entrega é de verdade.");
	}

	// Never the words of whoever cancelled it: they were written for the people of the
	// company.
	private static String causeOf(OrderNews news) {
		return switch (news.cancellationReason()) {
			case INSUFFICIENT_STOCK -> " porque não há mais unidades de um dos produtos";
			case PAYMENT_DECLINED -> " porque o pagamento não foi aprovado";
			case PAYMENT_EXPIRED -> " porque o pagamento não foi feito no prazo";
			case PROVIDER_UNAVAILABLE -> " porque não foi possível fazer a cobrança";
			case USER_REQUEST -> "";
		};
	}

	private static String moneyOf(OrderNews news) {
		if (news.paid()) {
			return "O valor de " + money(news.totalCents()) + " será devolvido por inteiro.";
		}
		return switch (news.cancellationReason()) {
			case INSUFFICIENT_STOCK, PAYMENT_DECLINED -> "Nada foi cobrado.";
			// The money may be on its way: a payment that comes late goes back (RN22).
			case PAYMENT_EXPIRED, PROVIDER_UNAVAILABLE, USER_REQUEST ->
				"Se algum pagamento já foi feito, o valor será devolvido por inteiro.";
		};
	}

	private static List<String> greeted(OrderNews news, List<String> paragraphs) {
		return Stream.concat(Stream.of("Olá, " + news.customerName() + "."), paragraphs.stream()).toList();
	}

	private static String money(long cents) {
		return NumberFormat.getCurrencyInstance(BRAZIL).format(BigDecimal.valueOf(cents, 2));
	}

	String text() {
		return String.join("\n\n", this.paragraphs) + "\n\n--\n" + this.footer + "\n";
	}

	// Whatever comes from the order is text, and never HTML.
	String html() {
		String body = this.paragraphs.stream()
			.map((paragraph) -> "<p style=\"margin:0 0 16px\">" + HtmlUtils.htmlEscape(paragraph, "UTF-8") + "</p>")
			.collect(Collectors.joining("\n"));
		return """
				<!DOCTYPE html>
				<html lang="pt-BR">
				<head><meta charset="UTF-8"><title>%s</title></head>
				<body style="margin:0;padding:24px;background:#f3f5f7;color:#1b2430;font:16px/1.5 Arial,sans-serif">
				<div style="max-width:560px;margin:0 auto;padding:32px;background:#ffffff;border-radius:12px">
				<p style="margin:0 0 24px;font-size:20px;font-weight:bold;color:#0f766e">Pedimova</p>
				%s
				<p style="margin:24px 0 0;padding-top:16px;border-top:1px solid #dfe4ea;color:#5b6675;font-size:13px">%s</p>
				</div>
				</body>
				</html>
				"""
			.formatted(HtmlUtils.htmlEscape(this.subject, "UTF-8"), body, HtmlUtils.htmlEscape(this.footer, "UTF-8"));
	}

}
