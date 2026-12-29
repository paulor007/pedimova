package br.com.pedimova.ops.infrastructure.messaging;

import java.util.List;
import java.util.UUID;

import br.com.pedimova.ops.Platform;
import br.com.pedimova.ops.PlatformTests;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.jdbc.core.simple.JdbcClient;

import static br.com.pedimova.ops.Platform.eventually;
import static org.assertj.core.api.Assertions.assertThat;

/*
 * From what the services tell in RabbitMQ to the trail, with the queues and the accounts
 * of the platform.
 */
@PlatformTests
@ExtendWith(OutputCaptureExtension.class)
class AuditListenerTests {

	private final UUID event = UUID.randomUUID();

	@Autowired
	private Platform platform;

	@Autowired
	private JdbcClient jdbc;

	@BeforeEach
	void startEmpty() {
		this.platform.startEmpty();
	}

	@Test
	void writesDownAnEventAndWhoItGoesTo() {
		tell("order.cancelled");

		eventually(() -> assertThat(deliveries()).containsExactly("inventory.orders WAITING",
				"notifications.orders WAITING", "payments.orders WAITING"));
		assertThat(this.jdbc.sql("SELECT concat_ws(' ', type, order_number, occurred_at, trace_id) FROM event")
			.query(String.class)
			.single()).startsWith("ORDER_CANCELLED 1042 2026-12-29").endsWith(Platform.TRACE);
	}

	// Neither in the database nor in the log.
	@Test
	void keepsNothingOfTheCustomer(CapturedOutput output) {
		tell("order.paid");

		eventually(() -> assertThat(events()).isEqualTo(1));
		assertThat(this.jdbc.sql("SELECT content::text FROM event").query(String.class).single())
			.contains("\"customer\":\"[omitido]\"")
			.doesNotContain("Ana")
			.doesNotContain("example.com");
		assertThat(output).doesNotContain("Ana Lima").doesNotContain("example.com");
	}

	@Test
	void writesDownAnEventOnce() {
		tell("order.paid");
		receipt("notifications.orders", "PROCESSED", "");
		tell("order.paid");
		tellAnother();

		eventually(() -> assertThat(events()).isEqualTo(2));
		assertThat(deliveries()).containsExactly("notifications.orders PROCESSED");
	}

	// What a visitor does with an order keeps the session open; what the platform goes on
	// doing by itself does not.
	@ParameterizedTest
	@CsvSource({ "order.created, true", "payment.approved, true", "order.cancelled, true", "order.paid, false" })
	void keepsTheSessionOfTheLabOpen(String type, boolean used) {
		this.jdbc.sql("""
				INSERT INTO lab_session (code, started_at, started_by, last_used_at)
				VALUES ('lab-aaaaaaaaaaaaaaaa', now() - interval '1 hour', 'Ana', now() - interval '20 min'),
				       ('lab-bbbbbbbbbbbbbbbb', now() - interval '1 hour', 'Ana', now() - interval '20 min'),
				       ('lab-cccccccccccccccc', now() - interval '1 hour', 'Ana', now() - interval '40 min')
				""").update();

		for (String session : List.of("lab-aaaaaaaaaaaaaaaa", "lab-cccccccccccccccc")) {
			UUID id = UUID.randomUUID();
			this.platform.tellTheTrailOfTheLab(session, id, type, Platform.orderEvent(id, type, 1042));
		}
		tellAnother();

		eventually(() -> assertThat(events()).isEqualTo(3));
		assertThat(this.jdbc
			.sql("SELECT code FROM lab_session WHERE last_used_at > now() - interval '1 min' ORDER BY code")
			.query(String.class)
			.list()).isEqualTo(used ? List.of("lab-aaaaaaaaaaaaaaaa") : List.of());
	}

	// The service is as fast as the trail.
	@Test
	void takesTheAnswerThatComesBeforeTheEvent() {
		receipt("inventory.orders", "PROCESSED", "");
		tell("order.shipped");

		eventually(() -> assertThat(deliveries()).containsExactly("inventory.orders PROCESSED",
				"notifications.orders WAITING"));
	}

	@Test
	void followsTheAttemptsOfAService() {
		tell("order.paid");
		receipt("notifications.orders", "RETRYING",
				",\"attempts\":1,\"nextTryAt\":\"2026-12-29T12:00:11Z\",\"reason\":\"MailNotSentException\"");
		eventually(() -> assertThat(deliveries())
			.containsExactly("notifications.orders RETRYING 1 MailNotSentException next"));

		receipt("notifications.orders", "DEAD", ",\"attempts\":5,\"reason\":\"NotificationGivenUpException\"");
		eventually(() -> assertThat(deliveries())
			.containsExactly("notifications.orders DEAD 5 NotificationGivenUpException"));

		receipt("notifications.orders", "PROCESSED", ",\"attempts\":null,\"nextTryAt\":null,\"reason\":null");
		eventually(() -> assertThat(deliveries()).containsExactly("notifications.orders PROCESSED"));
	}

	// Held up behind others, it comes after the decision of the person.
	@Test
	void keepsADiscardFromWhatWasSaidBeforeIt() {
		tell("order.paid");
		eventually(() -> assertThat(deliveries()).containsExactly("notifications.orders WAITING"));
		discarded("2026-12-29T12:00:02Z");

		receipt("notifications.orders", "DEAD", ",\"attempts\":5,\"reason\":\"NotificationGivenUpException\"");
		tellAnother();
		eventually(() -> assertThat(events()).isEqualTo(2));
		assertThat(deliveries()).containsExactly("notifications.orders DISCARDED");

		// The same event, sent twice by its service, was dealt with after all.
		discarded("2026-12-29T12:00:00Z");
		receipt("notifications.orders", "PROCESSED", "");
		eventually(() -> assertThat(deliveries()).containsExactly("notifications.orders PROCESSED"));
	}

	// It does not stop the ones behind it, and is not lost.
	@ParameterizedTest
	@ValueSource(strings = { "Isto não é um JSON", "{\"type\":\"order.paid\"}",
			"{\"id\":\"8f7d2a34-0000-4000-8000-000000000001\",\"type\":\"order.painted\",\"occurredAt\":\"2026-12-29T12:00:00Z\"}",
			"{\"id\":\"8f7d2a34-0000-4000-8000-000000000001\",\"type\":\"order.paid\"}" })
	void setsAsideWhatItCannotRead(String body) {
		this.platform.tellTheTrail(this.event, "order.paid", body);
		tellAnother();

		eventually(() -> assertThat(events()).isEqualTo(1));
		eventually(() -> assertThat(this.platform.waitingIn("ops.events.dlq")).isEqualTo(1));
	}

	@ParameterizedTest
	@ValueSource(strings = { "inventory.orders WAITING", "inventory.orders DISCARDED", "inventory.lost PROCESSED" })
	void setsAsideAReceiptThatNoServiceGives(String receipt) {
		receipt(receipt.split(" ")[0], receipt.split(" ")[1], "");

		eventually(() -> assertThat(this.platform.waitingIn("ops.events.dlq")).isEqualTo(1));
		assertThat(deliveries()).isEmpty();
	}

	private void tell(String type) {
		this.platform.tellTheTrail(this.event, type, Platform.orderEvent(this.event, type, 1042));
	}

	private void tellAnother() {
		UUID another = UUID.randomUUID();
		this.platform.tellTheTrail(another, "order.paid", Platform.orderEvent(another, "order.paid", 1043));
	}

	private void receipt(String queue, String status, String more) {
		this.platform.receipt(this.event, queue, status, more);
	}

	private void discarded(String at) {
		this.jdbc.sql("""
				UPDATE delivery SET status = 'DISCARDED', updated_at = :at::timestamptz, decided_by = 'Ana Souza',
					decided_at = :at::timestamptz WHERE event_id = :event
				""").param("at", at).param("event", this.event).update();
	}

	private int events() {
		return this.jdbc.sql("SELECT count(*) FROM event").query(Integer.class).single();
	}

	private List<String> deliveries() {
		return this.jdbc
			.sql("""
					SELECT concat_ws(' ', queue, status, attempts, reason, CASE WHEN next_try_at IS NOT NULL THEN 'next' END)
					FROM delivery WHERE event_id = ? ORDER BY queue
					""")
			.param(this.event)
			.query(String.class)
			.list();
	}

}
