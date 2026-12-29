package br.com.pedimova.payment.infrastructure.provider;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import br.com.pedimova.payment.Payments;
import br.com.pedimova.payment.PostgresTestConfiguration;
import br.com.pedimova.payment.domain.model.PaymentMethod;
import br.com.pedimova.payment.domain.model.PaymentRequest;
import br.com.pedimova.payment.domain.model.SimulatedAct;
import br.com.pedimova.payment.domain.service.OrderNewsService;
import br.com.pedimova.payment.domain.service.Provider;
import br.com.pedimova.payment.infrastructure.provider.RecordingService.Answer;
import br.com.pedimova.payment.infrastructure.provider.RecordingService.Received;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.transaction.support.TransactionTemplate;

import static org.assertj.core.api.Assertions.assertThat;

/*
 * What goes to the provider of a payment of the lab, over the network: the provider has to
 * know whose session it is, or it could not fail for that one alone.
 */
@SpringBootTest
@Import(PostgresTestConfiguration.class)
class LabProviderCallsTests {

	private static final String SESSION = "lab-7f3kq2m5xw4tb6ha";

	private static final RecordingService service = RecordingService.start();

	@Autowired
	private ProviderCalls providerCalls;

	@Autowired
	private Provider provider;

	@Autowired
	private OrderNewsService orderNews;

	@Autowired
	private JdbcClient jdbc;

	@Autowired
	private TransactionTemplate transaction;

	@DynamicPropertySource
	static void theProvider(DynamicPropertyRegistry registry) {
		registry.add("pedimova.provider.address", service::address);
	}

	@AfterAll
	static void stop() {
		service.close();
	}

	@BeforeEach
	void doesNotAnswerWell() {
		service.answers(Answer.of(503, Map.of(), ""));
	}

	@AfterEach
	void clean() {
		new Payments(this.jdbc, this.transaction).removeAll();
	}

	@Test
	void saysTheSessionOfTheOrder() {
		requested(1001, SESSION);

		this.providerCalls.makeWaiting(SESSION);

		Received received = service.received().getFirst();
		assertThat(received.headers().get("Baggage")).containsExactly("pedimova.lab=" + SESSION);
		// Two minutes, to be seen expiring.
		assertThat(received.body()).contains("\"validitySeconds\":120");
	}

	@Test
	void saysNothingForTheOthers() {
		requested(1001, null);

		this.providerCalls.makeWaiting(null);

		Received received = service.received().getFirst();
		assertThat(received.headers()).doesNotContainKey("Baggage");
		assertThat(received.body()).contains("\"validitySeconds\":900");
	}

	@Test
	void playsTheCustomer() {
		UUID payment = UUID.randomUUID();
		service.answers(Answer.of(200, Map.of(), "{}"));

		this.provider.play(payment, SimulatedAct.PAY, null);
		this.provider.play(payment, SimulatedAct.REFUSE, SESSION);
		this.provider.play(payment, SimulatedAct.CONFIRM_AGAIN, SESSION);

		String charge = "/simulation/charges/" + payment;
		assertThat(service.received()).extracting((received) -> received.address() + " " + received.body())
			.isEqualTo(List.of(charge + "/payment {\"approved\":true}", charge + "/payment {\"approved\":false}",
					charge + "/confirmation "));
	}

	private void requested(long number, String labSession) {
		this.orderNews.paymentRequested(UUID.randomUUID(),
				new PaymentRequest(UUID.randomUUID(), number, PaymentMethod.PIX, 32880, null, labSession));
	}

}
