package br.com.pedimova.ops.api.controller;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.stream.IntStream;

import br.com.pedimova.ops.Platform;
import br.com.pedimova.ops.PlatformTests;
import com.jayway.jsonpath.JsonPath;
import org.awaitility.Awaitility;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import org.springframework.amqp.core.Message;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;

import static br.com.pedimova.ops.Platform.eventually;
import static org.assertj.core.api.Assertions.assertThat;

/*
 * The messages that failed, from the dead letter queues of a real RabbitMQ to the API,
 * and back.
 */
@PlatformTests
@ExtendWith(OutputCaptureExtension.class)
class DeadLetterControllerTests {

	private static final String QUEUE = "notifications.orders";

	private static final String DLQ = QUEUE + ".dlq";

	private final UUID event = UUID.randomUUID();

	@Autowired
	private Platform platform;

	@Autowired
	private MockMvcTester mvc;

	@Autowired
	private JdbcClient jdbc;

	@BeforeEach
	void startEmpty() {
		this.platform.startEmpty();
	}

	@Test
	void showsAMessageAndWhatItsServiceSaidOfIt() {
		failed();

		assertThat(this.mvc.get().uri("/ops/dead-letters")).hasStatusOk().bodyJson().isLenientlyEqualTo("""
				{"total":1,"messages":[{"queue":"notifications.orders","key":"%1$s","service":"NOTIFICATIONS",
				 "eventId":"%1$s","type":"ORDER_PAID","orderNumber":1042,"reason":"NotificationGivenUpException",
				 "attempts":5,"traceId":"%2$s"}]}
				""".formatted(this.event, Platform.TRACE));
		assertThat(this.mvc.get().uri("/ops/dead-letters")).bodyJson()
			.extractingPath("$.messages[0].diedAt")
			.asString()
			.startsWith("20");
	}

	// The message has them, and it is read to know the order it is about.
	@Test
	void neverShowsTheCustomer(CapturedOutput output) {
		failed();

		assertThat(this.mvc.get().uri("/ops/dead-letters")).hasStatusOk()
			.body()
			.asString()
			.doesNotContain("Ana")
			.doesNotContain("example.com");
		assertThat(output).doesNotContain("Ana Lima").doesNotContain("example.com");
	}

	// To look is not to take: however many times, the messages stay. The one that goes
	// back is the one asked for, wherever it is in the queue.
	@Test
	void leavesEveryMessageWhereItIs() {
		List<UUID> events = IntStream.range(0, 3).mapToObj((number) -> UUID.randomUUID()).toList();
		events.forEach((id) -> this.platform.fail(id.toString(), "order.paid", QUEUE,
				Platform.orderEvent(id, "order.paid", 1042)));

		for (int time = 0; time < 3; time++) {
			assertThat(this.mvc.get().uri("/ops/dead-letters")).bodyJson().extractingPath("$.total").isEqualTo(3);
		}

		assertThat(this.mvc.get().uri("/ops/dead-letters/count")).bodyJson().isStrictlyEqualTo("{\"total\":3}");
		assertThat(this.platform.waitingIn(DLQ)).isEqualTo(3);
		for (UUID id : List.of(events.get(2), events.get(0), events.get(1))) {
			sendBack(QUEUE, id.toString());
			assertThat(this.platform.next(QUEUE).getMessageProperties().getMessageId()).isEqualTo(id.toString());
		}
	}

	// Two people looking at the same time: neither finds the queue empty.
	@Test
	void showsTheSameToWhoeverLooksAtTheSameTime() {
		failed();

		List<CompletableFuture<Integer>> looks = IntStream.range(0, 12)
			.mapToObj((number) -> CompletableFuture
				.supplyAsync(() -> this.mvc.get()
					.uri((number % 2 == 0) ? "/ops/dead-letters" : "/ops/dead-letters/count")
					.exchange())
				.thenApply(DeadLetterControllerTests::totalIn))
			.toList();

		assertThat(looks).extracting(CompletableFuture::join).containsOnly(1);
	}

	@Test
	void sendsAMessageBackAsItCameTheFirstTime() {
		failed();

		sendBack(QUEUE, this.event.toString());

		assertThat(this.platform.waitingIn(DLQ)).isZero();
		Message again = this.platform.next(QUEUE);
		assertThat(new String(again.getBody(), StandardCharsets.UTF_8))
			.isEqualTo(Platform.orderEvent(this.event, "order.paid", 1042));
		assertThat(again.getMessageProperties().getMessageId()).isEqualTo(this.event.toString());
		assertThat(again.getMessageProperties().getType()).isEqualTo("order.paid");
		// What RabbitMQ writes on a message that failed starts so.
		assertThat(again.getMessageProperties().getHeaders().keySet()).noneMatch((name) -> name.startsWith("x-"));
		assertThat(again.getMessageProperties().<String>getHeader("traceparent")).contains(Platform.TRACE);
		assertThat(delivery()).isEqualTo("RETRYING test-user");
	}

	@Test
	void followsTheMessageThatWasSentBack() {
		failed();
		sendBack(QUEUE, this.event.toString());

		this.platform.receipt(this.event, QUEUE, "PROCESSED", "");

		eventually(() -> assertThat(delivery()).isEqualTo("PROCESSED test-user"));
	}

	@Test
	void takesOutOnlyTheMessageThatIsDiscarded() {
		UUID before = UUID.randomUUID();
		UUID after = UUID.randomUUID();
		this.platform.fail(before.toString(), "order.paid", QUEUE, Platform.orderEvent(before, "order.paid", 1041));
		failed();
		this.platform.fail(after.toString(), "order.paid", QUEUE, Platform.orderEvent(after, "order.paid", 1043));

		assertThat(this.mvc.delete().uri("/ops/dead-letters/{queue}/{key}", QUEUE, this.event))
			.hasStatus(HttpStatus.NO_CONTENT);

		assertThat(delivery()).isEqualTo("DISCARDED test-user");
		assertThat(this.mvc.get().uri("/ops/dead-letters")).bodyJson()
			.extractingPath("$.messages[*].key")
			.asArray()
			.containsExactlyInAnyOrder(before.toString(), after.toString());
		assertThat(this.platform.waitingIn(QUEUE)).isZero();
	}

	// No queue takes it: it does not leave the one where it is, and the trail does not
	// say that it did.
	@Test
	void losesNothingWhenTheMessageCannotGoBack() {
		failed();
		this.platform.rabbitmqctl("delete_queue", "-p", "pedimova", QUEUE);
		try {
			assertThat(this.mvc.post().uri("/ops/dead-letters/{queue}/{key}/redelivery", QUEUE, this.event))
				.hasStatus(HttpStatus.SERVICE_UNAVAILABLE)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson()
				.extractingPath("$.type")
				.isEqualTo("urn:pedimova:problem:broker-unavailable");
		}
		finally {
			this.platform.rabbitmqctl("import_definitions", "/etc/rabbitmq/definitions.json");
		}

		assertThat(this.platform.waitingIn(DLQ)).isEqualTo(1);
		assertThat(delivery()).isEqualTo("DEAD");
	}

	// Asked again, or decided by someone else meanwhile.
	@Test
	void saysThatAMessageIsNoLongerThere() {
		failed();
		sendBack(QUEUE, this.event.toString());

		assertThat(this.mvc.post().uri("/ops/dead-letters/{queue}/{key}/redelivery", QUEUE, this.event))
			.hasStatus(HttpStatus.NOT_FOUND);
		assertThat(this.mvc.delete().uri("/ops/dead-letters/{queue}/{key}", QUEUE, this.event))
			.hasStatus(HttpStatus.NOT_FOUND)
			.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON);
		assertThat(this.platform.waitingIn(QUEUE)).isEqualTo(1);
		assertThat(delivery()).isEqualTo("RETRYING test-user");
	}

	@ParameterizedTest
	@ValueSource(strings = { "inventory.lost", "notifications.orders.dlq", "ops" })
	void knowsNoOtherQueue(String queue) {
		assertThat(this.mvc.delete().uri("/ops/dead-letters/{queue}/{key}", queue, this.event))
			.hasStatus(HttpStatus.NOT_FOUND);
	}

	// Nobody could read it, and a person still decides about it.
	@Test
	void dealsWithAMessageThatIsNoEvent() {
		this.platform.fail(null, "order.paid", QUEUE, "Isto não é um JSON");

		assertThat(this.mvc.get().uri("/ops/dead-letters")).bodyJson().isLenientlyEqualTo("""
				{"total":1,"messages":[{"queue":"notifications.orders","eventId":null,"type":"ORDER_PAID",
				 "orderNumber":null,"reason":null,"attempts":null}]}
				""");
		String key = JsonPath.read(bodyOf("/ops/dead-letters"), "$.messages[0].key");
		assertThat(key).matches("body-[0-9a-f]{64}");
		assertThat(this.mvc.delete().uri("/ops/dead-letters/{queue}/{key}", QUEUE, key))
			.hasStatus(HttpStatus.NO_CONTENT);
		assertThat(this.platform.waitingIn(DLQ)).isZero();
	}

	// It failed before there was a trail: there is nothing to open.
	@Test
	void doesNotLinkToAnEventThatTheTrailDoesNotHave() {
		this.platform.fail(this.event.toString(), "order.paid", QUEUE,
				Platform.orderEvent(this.event, "order.paid", 1042));

		assertThat(this.mvc.get().uri("/ops/dead-letters")).bodyJson().extractingPath("$.messages[0].eventId").isNull();
		sendBack(QUEUE, this.event.toString());
		assertThat(this.platform.waitingIn(QUEUE)).isEqualTo(1);
	}

	@Test
	void showsTheLastToFailFirst() {
		UUID older = UUID.randomUUID();
		this.platform.fail(older.toString(), "order.paid", QUEUE, Platform.orderEvent(older, "order.paid", 7));
		// RabbitMQ writes the moment in seconds.
		Awaitility.await().pollDelay(Duration.ofMillis(1100)).until(() -> true);
		this.platform.fail(this.event.toString(), "order.cancelled", "inventory.orders",
				Platform.orderEvent(this.event, "order.cancelled", 8));

		assertThat(this.mvc.get().uri("/ops/dead-letters")).bodyJson()
			.extractingPath("$.messages[*].key")
			.asArray()
			.containsExactly(this.event.toString(), older.toString());
	}

	@Test
	void saysThatRabbitDoesNotAnswer() {
		failed();
		this.platform.rabbitmqctl("stop_app");
		try {
			assertThat(this.mvc.get().uri("/ops/dead-letters")).hasStatus(HttpStatus.SERVICE_UNAVAILABLE);
			assertThat(this.mvc.get().uri("/ops/dead-letters/count")).hasStatus(HttpStatus.SERVICE_UNAVAILABLE);
			assertThat(this.mvc.delete().uri("/ops/dead-letters/{queue}/{key}", QUEUE, this.event))
				.hasStatus(HttpStatus.SERVICE_UNAVAILABLE);
			assertThat(this.mvc.get().uri("/ops/events/{id}", this.event)).hasStatusOk();
		}
		finally {
			this.platform.rabbitmqctl("start_app");
			this.platform.rabbitmqctl("await_startup");
		}

		eventually(() -> assertThat(this.mvc.get().uri("/ops/dead-letters/count")).bodyJson()
			.isStrictlyEqualTo("{\"total\":1}"));
		assertThat(delivery()).isEqualTo("DEAD");
	}

	// RN30: while the session is open, what it broke is its own to mend.
	@Test
	void leavesAMessageOfTheLabToItsSession() {
		String mine = startSession();
		String another = startSession();
		failedInTheLab(mine);

		assertThat(this.mvc.get().uri("/ops/dead-letters")).bodyJson().isLenientlyEqualTo("""
				{"total":1,"messages":[{"key":"%s","labSession":"%s","reserved":true}]}
				""".formatted(this.event, mine));
		assertThat(this.mvc.get().uri("/ops/dead-letters").header("baggage", "pedimova.lab=" + mine)).bodyJson()
			.extractingPath("$.messages[0].reserved")
			.isEqualTo(false);
		for (String who : List.of("another=1", "pedimova.lab=" + another)) {
			assertThat(this.mvc.post()
				.uri("/ops/dead-letters/{queue}/{key}/redelivery", QUEUE, this.event)
				.header("baggage", who)).hasStatus(HttpStatus.FORBIDDEN)
				.bodyJson()
				.extractingPath("$.type")
				.isEqualTo("urn:pedimova:problem:another-lab-session");
			assertThat(
					this.mvc.delete().uri("/ops/dead-letters/{queue}/{key}", QUEUE, this.event).header("baggage", who))
				.hasStatus(HttpStatus.FORBIDDEN);
		}
		assertThat(this.platform.waitingIn(DLQ)).isEqualTo(1);
		assertThat(delivery()).isEqualTo("DEAD");

		assertThat(this.mvc.post()
			.uri("/ops/dead-letters/{queue}/{key}/redelivery", QUEUE, this.event)
			.header("baggage", "pedimova.lab=" + mine)).hasStatus(HttpStatus.NO_CONTENT);
		// Its service still knows whose it is.
		assertThat(this.platform.next(QUEUE).getMessageProperties().<String>getHeader("baggage"))
			.isEqualTo("pedimova.lab=" + mine);
	}

	// Nobody would come back for it.
	@Test
	void leavesAMessageOfASessionThatIsOverToAnyone() {
		String mine = startSession();
		failedInTheLab(mine);
		assertThat(this.mvc.delete().uri("/ops/lab/session").header("baggage", "pedimova.lab=" + mine))
			.hasStatus(HttpStatus.NO_CONTENT);

		assertThat(this.mvc.get().uri("/ops/dead-letters")).bodyJson()
			.extractingPath("$.messages[0].reserved")
			.isEqualTo(false);
		assertThat(this.mvc.delete().uri("/ops/dead-letters/{queue}/{key}", QUEUE, this.event))
			.hasStatus(HttpStatus.NO_CONTENT);
	}

	// Who is in the lab still takes care of the shop.
	@Test
	void letsASessionOfTheLabDecideAboutAnOrdinaryMessage() {
		failed();

		assertThat(this.mvc.delete()
			.uri("/ops/dead-letters/{queue}/{key}", QUEUE, this.event)
			.header("baggage", "pedimova.lab=" + startSession())).hasStatus(HttpStatus.NO_CONTENT);
	}

	// The panel counts what failed without anyone wanting it to.
	@Test
	void doesNotCountTheMessagesOfTheLab() {
		failed();
		UUID ofTheLab = UUID.randomUUID();
		this.platform.failInTheLab("lab-aaaaaaaaaaaaaaaa", ofTheLab.toString(), "order.paid", QUEUE,
				Platform.orderEvent(ofTheLab, "order.paid", 1050));

		assertThat(this.mvc.get().uri("/ops/dead-letters/count")).bodyJson().isStrictlyEqualTo("{\"total\":1}");
		assertThat(this.mvc.get().uri("/ops/dead-letters")).bodyJson().extractingPath("$.total").isEqualTo(2);
	}

	private String startSession() {
		try {
			return JsonPath.read(this.mvc.post().uri("/ops/lab/sessions").exchange().getResponse().getContentAsString(),
					"$.session.code");
		}
		catch (IOException ex) {
			throw new UncheckedIOException(ex);
		}
	}

	private void failedInTheLab(String session) {
		String body = Platform.orderEvent(this.event, "order.paid", 1042);
		this.platform.tellTheTrailOfTheLab(session, this.event, "order.paid", body);
		this.platform.receipt(this.event, QUEUE, "DEAD", ",\"attempts\":5,\"reason\":\"NotificationGivenUpException\"");
		this.platform.failInTheLab(session, this.event.toString(), "order.paid", QUEUE, body);
		eventually(() -> assertThat(delivery()).isEqualTo("DEAD"));
	}

	// As the notification service leaves it after its last attempt.
	private void failed() {
		String body = Platform.orderEvent(this.event, "order.paid", 1042);
		this.platform.tellTheTrail(this.event, "order.paid", body);
		this.platform.receipt(this.event, QUEUE, "DEAD", ",\"attempts\":5,\"reason\":\"NotificationGivenUpException\"");
		this.platform.fail(this.event.toString(), "order.paid", QUEUE, body);
		eventually(() -> assertThat(delivery()).isEqualTo("DEAD"));
	}

	private void sendBack(String queue, String key) {
		assertThat(this.mvc.post().uri("/ops/dead-letters/{queue}/{key}/redelivery", queue, key))
			.hasStatus(HttpStatus.NO_CONTENT);
	}

	private String delivery() {
		return this.jdbc.sql("SELECT concat_ws(' ', status, decided_by) FROM delivery WHERE event_id = ?")
			.param(this.event)
			.query(String.class)
			.optional()
			.orElse(null);
	}

	private String bodyOf(String path) {
		try {
			return this.mvc.get().uri(path).exchange().getResponse().getContentAsString(StandardCharsets.UTF_8);
		}
		catch (IOException ex) {
			throw new UncheckedIOException(ex);
		}
	}

	private static int totalIn(MvcTestResult result) {
		try {
			return JsonPath.read(result.getResponse().getContentAsString(), "$.total");
		}
		catch (IOException ex) {
			throw new UncheckedIOException(ex);
		}
	}

}
