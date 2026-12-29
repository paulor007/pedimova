package br.com.pedimova.notification.infrastructure.mail;

import java.util.List;
import java.util.Map;

import br.com.pedimova.notification.MailTestConfiguration;
import br.com.pedimova.notification.MailTestConfiguration.MailServer;
import br.com.pedimova.notification.OrderNewsExamples;
import br.com.pedimova.notification.PostgresTestConfiguration;
import br.com.pedimova.notification.domain.model.OrderNews;
import br.com.pedimova.notification.domain.service.CustomerMail;
import br.com.pedimova.notification.domain.service.MailNotSentException;
import com.jayway.jsonpath.JsonPath;
import io.opentelemetry.api.baggage.Baggage;
import io.opentelemetry.context.Scope;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.web.client.RestClient;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatExceptionOfType;

/*
 * The e-mail as the mail server gets it, by SMTP.
 */
@SpringBootTest
@Import({ PostgresTestConfiguration.class, MailTestConfiguration.class })
class SmtpCustomerMailTests {

	private static final FakeOps ops = new FakeOps();

	private final RestClient http = RestClient.create();

	@Autowired
	private CustomerMail customerMail;

	@Autowired
	private MailServer server;

	@DynamicPropertySource
	static void address(DynamicPropertyRegistry registry) {
		registry.add("pedimova.notifications.lab", ops::address);
	}

	@AfterAll
	static void stop() {
		ops.close();
	}

	@AfterEach
	void clean() {
		ops.asked().clear();
		failuresAtTheRecipient(0);
		this.http.delete().uri(this.server.api("/messages")).retrieve().toBodilessEntity();
	}

	@Test
	void sendsTheMailWithBothFormats() {
		OrderNews news = OrderNewsExamples.paidBy("João Araújo");

		this.customerMail.send(news);

		String mail = lastMail();
		assertThat(JsonPath.<String>read(mail, "$.Subject")).isEqualTo("Pedido 1042 confirmado");
		assertThat(JsonPath.<String>read(mail, "$.From.Address")).isEqualTo("pedidos@pedimova.test");
		assertThat(JsonPath.<List<String>>read(mail, "$.To[*].Address")).containsExactly(OrderNewsExamples.EMAIL);
		assertThat(JsonPath.<String>read(mail, "$.MessageID")).isEqualTo(news.eventId() + "@pedimova.test");
		assertThat(JsonPath.<String>read(mail, "$.Text")).contains("Olá, João Araújo.");
		assertThat(JsonPath.<String>read(mail, "$.HTML")).contains("Olá, João Araújo.").contains("lang=\"pt-BR\"");
		assertThat(this.http.get().uri(this.server.api("/message/latest/headers")).retrieve().body(String.class))
			.contains("auto-generated");
	}

	// What the server answers often has the address of the customer: it stays out.
	@Test
	void saysOnlyWhatKindOfFailureItWas() {
		failuresAtTheRecipient(100);

		assertThatExceptionOfType(MailNotSentException.class)
			.isThrownBy(() -> this.customerMail.send(OrderNewsExamples.paid()))
			.withNoCause()
			.satisfies((ex) -> assertThat(ex.getMessage()).matches("[A-Za-z]+Exception"));
	}

	// RN27: only the orders of the session that asked for it.
	@Test
	void sendsNothingWhenItsSessionOfTheLabSaysSo() {
		ops.says(200, "{\"faults\":[\"PROVIDER_DOWN\",\"MAIL_FAILING\"]}");

		assertThatExceptionOfType(MailNotSentException.class)
			.isThrownBy(() -> inTheLab(() -> this.customerMail.send(OrderNewsExamples.paid())))
			.withMessage("SimulatedFault");
		assertThat(mails()).isZero();
		assertThat(ops.asked()).containsExactly("/lab/faults/lab-7f3kq2m5xw4tb6ha");

		this.customerMail.send(OrderNewsExamples.paid());
		assertThat(mails()).isEqualTo(1);
		assertThat(ops.asked()).hasSize(1);
	}

	// Without who turns it off, there is no fault.
	@ParameterizedTest
	@CsvSource({ "200, '{\"faults\":[\"PROVIDER_DOWN\"]}'", "200, '{}'", "200, '<html>'",
			"503, '{\"faults\":[\"MAIL_FAILING\"]}'" })
	void sendsTheMailWhenNobodySaysItsFaults(int status, String body) {
		ops.says(status, body);

		inTheLab(() -> this.customerMail.send(OrderNewsExamples.paid()));

		assertThat(mails()).isEqualTo(1);
	}

	private static void inTheLab(Runnable action) {
		try (Scope scope = Baggage.builder().put("pedimova.lab", "lab-7f3kq2m5xw4tb6ha").build().makeCurrent()) {
			action.run();
		}
	}

	private int mails() {
		return JsonPath.read(this.http.get().uri(this.server.api("/messages")).retrieve().body(String.class),
				"$.total");
	}

	private String lastMail() {
		return this.http.get().uri(this.server.api("/message/latest")).retrieve().body(String.class);
	}

	private void failuresAtTheRecipient(int percent) {
		Map<String, Object> failure = Map.of("ErrorCode", 451, "Probability", percent);
		this.http.method(HttpMethod.PUT)
			.uri(this.server.api("/chaos"))
			.contentType(MediaType.APPLICATION_JSON)
			.body(Map.of("Recipient", failure))
			.retrieve()
			.toBodilessEntity();
	}

}
