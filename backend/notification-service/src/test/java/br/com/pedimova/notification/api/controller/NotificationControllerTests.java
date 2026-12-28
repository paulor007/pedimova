package br.com.pedimova.notification.api.controller;

import br.com.pedimova.notification.OrderNewsExamples;
import br.com.pedimova.notification.PostgresTestConfiguration;
import br.com.pedimova.notification.SecurityTestConfiguration;
import br.com.pedimova.notification.domain.model.NotificationStatus;
import br.com.pedimova.notification.domain.model.OrderNews;
import br.com.pedimova.notification.domain.repository.Notifications;
import org.junit.jupiter.api.Test;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import org.springframework.transaction.annotation.Transactional;

import static org.assertj.core.api.Assertions.assertThat;

/*
 * The e-mails of an order, as its screen gets them (RF25). Each test takes back what it
 * wrote.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Transactional
@Import({ PostgresTestConfiguration.class, SecurityTestConfiguration.class })
class NotificationControllerTests {

	@Autowired
	private MockMvcTester mvc;

	@Autowired
	private Notifications notifications;

	@Test
	void listsTheMailsOfTheOrderWithoutSayingToWhom() {
		OrderNews news = OrderNewsExamples.paid();
		this.notifications.record(news, NotificationStatus.SENT, 2, null);

		MvcTestResult result = this.mvc.get().uri("/notifications/orders/1042").exchange();

		assertThat(result).hasStatusOk().bodyJson().extractingPath("$.length()").isEqualTo(1);
		assertThat(result).bodyJson().isLenientlyEqualTo("""
				[{ "id": "%s", "kind": "ORDER_PAID", "status": "SENT", "attempts": 2, "nextTryAt": null }]
				""".formatted(news.eventId()));
		assertThat(result).body().asString().doesNotContain(OrderNewsExamples.EMAIL).doesNotContain("Ana");
	}

	@Test
	void hasNothingToShowOfAnOrderItDidNotHearOf() {
		assertThat(this.mvc.get().uri("/notifications/orders/999999")).hasStatusOk().bodyText().isEqualTo("[]");
	}

	@Test
	void refusesANumberThatIsNotOne() {
		assertThat(this.mvc.get().uri("/notifications/orders/abc")).hasStatus(HttpStatus.BAD_REQUEST)
			.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON);
	}

}
