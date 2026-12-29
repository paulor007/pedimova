package br.com.pedimova.ops.api.controller;

import java.time.Duration;
import java.util.Arrays;
import java.util.List;
import java.util.stream.Stream;

import br.com.pedimova.ops.FakePrograms;
import br.com.pedimova.ops.PostgresTestConfiguration;
import br.com.pedimova.ops.SecurityTestConfiguration;
import br.com.pedimova.ops.domain.model.EventQueue;
import br.com.pedimova.ops.domain.model.PlatformProgram;
import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.MethodSource;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;

import static org.assertj.core.api.Assertions.assertThat;

/*
 * How the platform is (RF29), with the other programs and Prometheus over the network:
 * what this service asks, what it understands of the answers, and what it says when
 * there is none.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({ PostgresTestConfiguration.class, SecurityTestConfiguration.class })
class MonitoringControllerTests {

	private static final String CALLS = "sum by (job) (increase(http_server_requests_seconds_count[5m]))";

	private static final String ERRORS = "sum by (job) (increase(http_server_requests_seconds_count{status=~\"5..\"}[5m]))";

	private static final String SLOWEST = "histogram_quantile(0.95, "
			+ "sum by (job, le) (rate(http_server_requests_seconds_bucket[5m]))) >= 0";

	private static final String QUEUES = "{__name__=~\"rabbitmq_detailed_queue_(messages_ready|messages_unacked|consumers)\"}";

	private static final String ORDERS = "{\"job\":\"order-service\"}";

	private static final FakePrograms programs = new FakePrograms();

	@Autowired
	private MockMvcTester mvc;

	@DynamicPropertySource
	static void addresses(DynamicPropertyRegistry registry) {
		programs.register(registry);
	}

	@AfterAll
	static void stop() {
		programs.close();
	}

	@BeforeEach
	void startWell() {
		programs.startWell();
	}

	@Test
	void saysThatEveryProgramIsWell() {
		assertThat(statuses()).hasSize(8).containsOnly("UP");
		assertThat(this.<List<String>>read("$.programs[*].program")).containsExactly("GATEWAY", "MASTERDATA",
				"INVENTORY", "ORDERS", "PAYMENTS", "PAYMENT_PROVIDER", "NOTIFICATIONS", "OPS");
		assertThat(this.<List<Integer>>read("$.programs[*].answerMs")).allMatch((time) -> time >= 0 && time < 1000);
		assertThat(this.<String>read("$.checkedAt")).startsWith("20");
	}

	static Stream<Arguments> waysOfBeingOut() {
		return Stream.of(Arguments.of(503, "{\"status\":\"OUT_OF_SERVICE\"}"), Arguments.of(503, ""),
				Arguments.of(200, "{\"status\":\"DOWN\"}"), Arguments.of(200, "<html>"), Arguments.of(200, ""),
				Arguments.of(302, ""), Arguments.of(404, "{\"status\":\"UP\"}"));
	}

	// Only a yes counts as a yes, and one program out says nothing of the others.
	@ParameterizedTest
	@MethodSource("waysOfBeingOut")
	void saysWhichProgramIsOut(int status, String body) {
		programs.says(PlatformProgram.INVENTORY, "/actuator/health/readiness", status, body);

		assertThat(statusOf("INVENTORY")).isEqualTo("DOWN");
		assertThat(this.<List<Integer>>read("$.programs[?(@.program=='INVENTORY')].answerMs"))
			.containsExactly((Integer) null);
		assertThat(statuses()).filteredOn("UP"::equals).hasSize(7);
	}

	@Test
	void tellsASlowProgramFromOneThatIsOut() {
		programs.takes(PlatformProgram.ORDERS, Duration.ofMillis(1100));
		programs.takes(PlatformProgram.PAYMENTS, Duration.ofSeconds(4));
		long start = System.nanoTime();

		MvcTestResult answer = this.mvc.get().uri("/ops/monitoring").exchange();

		// It waits two seconds for whoever does not answer, and for all at once.
		assertThat(Duration.ofNanos(System.nanoTime() - start)).isLessThan(Duration.ofMillis(3500));
		assertThat(answer).bodyJson()
			.extractingPath("$.programs[*].status")
			.asArray()
			.containsExactly("UP", "UP", "UP", "SLOW", "DOWN", "UP", "UP", "UP");
	}

	@Test
	void bringsWhatTheMetricsSayOfTheCalls() {
		programs.metric(CALLS, ORDERS, "120.4", "{\"job\":\"gateway\"}", "300", "{\"job\":\"another-program\"}", "9");
		programs.metric(ERRORS, ORDERS, "6.02");
		programs.metric(SLOWEST, ORDERS, "0.0475", "{\"job\":\"gateway\"}", "0.21");

		assertThat(this.<Object>read("$.programs[?(@.program=='ORDERS')].calls"))
			.hasToString("[{\"count\":120,\"errorRate\":0.05,\"p95Ms\":47}]");
		assertThat(this.<Object>read("$.programs[?(@.program=='GATEWAY')].calls"))
			.hasToString("[{\"count\":300,\"errorRate\":0.0,\"p95Ms\":210}]");
		// Nobody called it, which is not the same as not knowing.
		assertThat(this.<Object>read("$.programs[?(@.program=='INVENTORY')].calls"))
			.hasToString("[{\"count\":0,\"errorRate\":0.0,\"p95Ms\":null}]");
	}

	@ParameterizedTest
	@CsvSource({ "20, 1.0, SLOW", "20, 0.99, UP", "19, 4.0, UP", "300, 2.5, SLOW" })
	void isSlowWhenTheCallsAreAndThereAreEnoughOfThem(String calls, String slowest, String expected) {
		programs.metric(CALLS, ORDERS, calls);
		programs.metric(SLOWEST, ORDERS, slowest);

		assertThat(statusOf("ORDERS")).isEqualTo(expected);
	}

	static Stream<Arguments> prometheusOut() {
		return Stream.of(Arguments.of(503, ""), Arguments.of(400, "{\"status\":\"error\"}"),
				Arguments.of(200, "{\"status\":\"error\"}"), Arguments.of(200, "<html>"), Arguments.of(200, ""));
	}

	// The health does not depend on the metrics.
	@ParameterizedTest
	@MethodSource("prometheusOut")
	void stillSaysWhoIsWellWithoutTheMetrics(int status, String body) {
		programs.prometheusSays(CALLS, status, body);
		programs.prometheusSays(QUEUES, status, body);
		programs.says(PlatformProgram.INVENTORY, "/actuator/health/readiness", 503, "");

		assertThat(this.<List<Object>>read("$.programs[*].calls")).hasSize(8).containsOnlyNulls();
		assertThat(this.<Object>read("$.queues")).isNull();
		assertThat(statuses()).filteredOn("UP"::equals).hasSize(7);
	}

	@Test
	void showsTheCircuits() {
		programs.circuit(PlatformProgram.PAYMENTS, "payment-provider", "OPEN", 10, 6);

		assertThat(this.<Object>read("$.circuits")).hasToString(
				"""
						[{"origin":"ORDERS","destination":"MASTERDATA","session":null,"state":"CLOSED","calls":0,"failures":0},\
						{"origin":"PAYMENTS","destination":"PAYMENT_PROVIDER","session":null,"state":"OPEN","calls":10,"failures":6}]""");
	}

	// A program that is out has its circuit in the list, in a state nobody knows.
	@Test
	void doesNotSayThatACircuitIsClosedWithoutKnowing() {
		programs.says(PlatformProgram.PAYMENTS, "/actuator/health/circuits", 503, "");
		programs.circuit(PlatformProgram.ORDERS, "masterdata-service", "SOMETHING_NEW", 3, 1);

		assertThat(this.<List<String>>read("$.circuits[*].state")).containsExactly(null, null);
		assertThat(this.<List<String>>read("$.circuits[*].origin")).containsExactly("ORDERS", "PAYMENTS");
	}

	@Test
	void addsUpEachQueue() {
		programs.metric(QUEUES, samples("notifications.orders", 4, 1, 1, "notifications.orders.retry-1", 2, 0, 0,
				"notifications.orders.retry-4", 3, 0, 0, "notifications.orders.dlq", 5, 1, 0));

		assertThat(this.<Object>read("$.queues[?(@.queue=='notifications.orders')]"))
			.hasToString("[{\"queue\":\"notifications.orders\",\"service\":\"NOTIFICATIONS\",\"ready\":4,"
					+ "\"processing\":1,\"retrying\":5,\"dead\":6,\"readers\":1}]");
		assertThat(this.<List<String>>read("$.queues[*].queue"))
			.containsExactlyElementsOf(Arrays.stream(EventQueue.values()).map(EventQueue::queueName).toList());
		assertThat(this.<List<Integer>>read("$.queues[?(@.queue!='notifications.orders')].ready")).containsOnly(0);
	}

	// Prometheus answers, and has nothing of RabbitMQ: that is not seven empty queues.
	@Test
	void doesNotTakeSilenceForEmptyQueues() {
		assertThat(this.<Object>read("$.queues")).isNull();

		programs.metric(QUEUES, "{\"__name__\":\"rabbitmq_detailed_queue_messages_ready\",\"queue\":\"orders.stock\"}",
				"2");
		assertThat(this.<Object>read("$.queues")).isNull();
	}

	// It asks what Docker asks, and not what only the program itself may see.
	@Test
	void asksOnlyForTheHealth() {
		assertThat(this.mvc.get().uri("/ops/monitoring")).hasStatusOk();

		assertThat(programs.asked()).filteredOn((question) -> !question.startsWith("prometheus"))
			.hasSize(10)
			.allMatch((question) -> question.endsWith("/actuator/health/readiness")
					|| question.endsWith("/actuator/health/circuits"));
	}

	// Every queue has its line of ready, processing and readers, as RabbitMQ gives them.
	private static String[] samples(Object... numbers) {
		Stream<Object[]> all = Stream.concat(
				Arrays.stream(EventQueue.values()).map((queue) -> new Object[] { queue.queueName(), 0, 0, 0 }),
				Stream.iterate(0, (index) -> index < numbers.length, (index) -> index + 4)
					.map((index) -> Arrays.copyOfRange(numbers, index, index + 4)));
		return all.flatMap((queue) -> Stream.of(sample("messages_ready", queue[0]), String.valueOf(queue[1]),
				sample("messages_unacked", queue[0]), String.valueOf(queue[2]), sample("consumers", queue[0]),
				String.valueOf(queue[3])))
			.toArray(String[]::new);
	}

	private static String sample(String measure, Object queue) {
		return "{\"__name__\":\"rabbitmq_detailed_queue_%s\",\"queue\":\"%s\"}".formatted(measure, queue);
	}

	private List<String> statuses() {
		return read("$.programs[*].status");
	}

	private String statusOf(String program) {
		return this.<List<String>>read("$.programs[?(@.program=='" + program + "')].status").getFirst();
	}

	private <T> T read(String path) {
		try {
			MvcTestResult answer = this.mvc.get().uri("/ops/monitoring").exchange();
			assertThat(answer).hasStatusOk();
			return JsonPath.read(answer.getResponse().getContentAsString(), path);
		}
		catch (java.io.UnsupportedEncodingException ex) {
			throw new IllegalStateException(ex);
		}
	}

}
