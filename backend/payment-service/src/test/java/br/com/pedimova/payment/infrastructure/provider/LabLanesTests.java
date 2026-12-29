package br.com.pedimova.payment.infrastructure.provider;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.atomic.AtomicInteger;

import br.com.pedimova.payment.Payments;
import br.com.pedimova.payment.PostgresTestConfiguration;
import br.com.pedimova.payment.domain.model.PaymentMethod;
import br.com.pedimova.payment.domain.model.PaymentRequest;
import br.com.pedimova.payment.domain.model.ProviderCall;
import br.com.pedimova.payment.domain.model.ProviderCharge;
import br.com.pedimova.payment.domain.model.ProviderCharge.State;
import br.com.pedimova.payment.domain.service.OrderNewsService;
import br.com.pedimova.payment.domain.service.Provider;
import org.awaitility.Awaitility;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.transaction.support.TransactionTemplate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.BDDMockito.willAnswer;

/*
 * The calls of the lab beside those of the shop (RN28): a provider that takes forever to
 * answer one session, and what happens meanwhile to everybody else. Who makes the call of
 * another waits forever too: that has to fail, and not to stop the tests.
 */
@Timeout(30)
@SpringBootTest
@Import(PostgresTestConfiguration.class)
class LabLanesTests {

	private static final String SLOW = "lab-aaaaaaaaaaaaaaaa";

	private static final String ANOTHER = "lab-bbbbbbbbbbbbbbbb";

	private final CountDownLatch release = new CountDownLatch(1);

	private final Map<String, AtomicInteger> atOnce = new ConcurrentHashMap<>();

	private final AtomicInteger mostAtOnce = new AtomicInteger();

	@Autowired
	private LabLanes labLanes;

	@Autowired
	private ProviderCalls providerCalls;

	@Autowired
	private OrderNewsService orderNews;

	@Autowired
	private JdbcClient jdbc;

	@Autowired
	private TransactionTemplate transaction;

	@MockitoBean
	private Provider provider;

	private long number = 1000;

	@BeforeEach
	void holdTheSlowSession() {
		willAnswer((asked) -> {
			ProviderCall call = asked.getArgument(0);
			if (call.labSession() != null) {
				AtomicInteger now = this.atOnce.computeIfAbsent(call.labSession(), (session) -> new AtomicInteger());
				this.mostAtOnce.accumulateAndGet(now.incrementAndGet(), Math::max);
				if (!ANOTHER.equals(call.labSession())) {
					this.release.await();
				}
				now.decrementAndGet();
			}
			return new ProviderCharge(State.PENDING, "ch_1", "PIX-SIMULADO-1", Instant.now().plusSeconds(120), null,
					null);
		}).given(this.provider).make(any());
	}

	@AfterEach
	void clean() {
		this.release.countDown();
		eventually(() -> assertThat(waiting()).isZero());
		new Payments(this.jdbc, this.transaction).removeAll();
	}

	@Test
	void letsTheShopAndTheOtherSessionsGoOn() {
		requested(SLOW);
		requested(SLOW);
		this.labLanes.start();
		eventually(() -> assertThat(this.atOnce).containsKey(SLOW));

		requested(null);
		requested(ANOTHER);
		this.providerCalls.makeWaiting(null);
		this.labLanes.start();

		eventually(() -> assertThat(charged()).containsExactlyInAnyOrder("shop", ANOTHER));
		this.release.countDown();
		eventually(() -> {
			this.labLanes.start();
			assertThat(charged()).hasSize(4);
		});
	}

	// The thread of the shop never makes a call that a visitor may have made slow.
	@Test
	void leavesTheCallsOfTheLabToTheirLanes() {
		requested(ANOTHER);

		this.providerCalls.makeWaiting(null);

		assertThat(charged()).isEmpty();
		this.labLanes.start();
		eventually(() -> assertThat(charged()).containsExactly(ANOTHER));
	}

	@Test
	void keepsOneLaneForEachSession() {
		requested(SLOW);
		requested(SLOW);
		requested(SLOW);

		for (int round = 0; round < 5; round++) {
			this.labLanes.start();
		}
		eventually(() -> assertThat(this.atOnce).containsKey(SLOW));
		this.release.countDown();

		eventually(() -> assertThat(charged()).containsExactly(SLOW, SLOW, SLOW));
		assertThat(this.mostAtOnce).hasValue(1);
	}

	@Test
	void hasSoManyLanesAndNoMore() {
		for (int session = 0; session < LabLanes.MOST + 3; session++) {
			requested("lab-cccccccccccccc" + (char) ('a' + session) + "a");
		}

		this.labLanes.start();
		eventually(() -> assertThat(this.atOnce).hasSize(LabLanes.MOST));
		this.labLanes.start();
		assertThat(this.atOnce).hasSize(LabLanes.MOST);
		this.release.countDown();

		eventually(() -> {
			this.labLanes.start();
			assertThat(charged()).hasSize(LabLanes.MOST + 3);
		});
	}

	private void requested(String labSession) {
		this.orderNews.paymentRequested(UUID.randomUUID(),
				new PaymentRequest(UUID.randomUUID(), ++this.number, PaymentMethod.PIX, 32880, null, labSession));
	}

	private List<String> charged() {
		return this.jdbc
			.sql("SELECT coalesce(lab_session, 'shop') FROM payment WHERE charge_id IS NOT NULL ORDER BY order_number")
			.query(String.class)
			.list();
	}

	private int waiting() {
		this.labLanes.start();
		return this.jdbc.sql("SELECT count(*) FROM payment WHERE lab_session IS NOT NULL AND charge_id IS NULL")
			.query(Integer.class)
			.single();
	}

	private static void eventually(org.awaitility.core.ThrowingRunnable assertion) {
		Awaitility.await().atMost(Duration.ofSeconds(10)).untilAsserted(assertion);
	}

}
