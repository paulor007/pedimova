package br.com.pedimova.gateway;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse.BodyHandlers;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;

import br.com.pedimova.gateway.RecordingService.Answer;
import io.opentelemetry.context.Context;
import io.opentelemetry.sdk.trace.ReadWriteSpan;
import io.opentelemetry.sdk.trace.ReadableSpan;
import io.opentelemetry.sdk.trace.SpanProcessor;
import io.opentelemetry.sdk.trace.data.SpanData;
import org.awaitility.Awaitility;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The traces start here: each call gets one, which the service continues, and nothing of
 * whoever is searched for goes in it (ADR 0024).
 */
@SpringBootTest(webEnvironment = WebEnvironment.RANDOM_PORT)
@Import(TracingTests.EndedSpans.class)
class TracingTests {

	private static final RecordingService masterdata = RecordingService.start();

	private final HttpClient client = HttpClient.newHttpClient();

	@LocalServerPort
	private int port;

	@Autowired
	private EndedSpans spans;

	@DynamicPropertySource
	static void services(DynamicPropertyRegistry registry) {
		registry.add("pedimova.services.masterdata", masterdata::address);
		TestIdentityProvider.register(registry);
	}

	@AfterAll
	static void stop() {
		masterdata.close();
	}

	@BeforeEach
	void startWithNoSpan() {
		masterdata.answers(Answer.of(200, Map.of("Content-Type", "application/json"), "{}"));
		this.spans.ended.clear();
	}

	@Test
	void givesEachCallATraceThatTheServiceContinues() throws Exception {
		get("/api/products");

		List<SpanData> call = endedSpans(2);
		assertThat(call).extracting(SpanData::getTraceId).containsOnly(call.getFirst().getTraceId());
		assertThat(masterdata.received()).singleElement()
			.satisfies((received) -> assertThat(received.headers().get("Traceparent")).singleElement()
				.asString()
				.contains(call.getFirst().getTraceId()));
	}

	@Test
	void keepsWhoeverIsSearchedForOutOfTheTraces() throws Exception {
		get("/api/customers?search=52998224725");

		assertThat(masterdata.received()).singleElement()
			.satisfies((received) -> assertThat(received.address()).endsWith("?search=52998224725"));
		assertThat(endedSpans(2))
			.allSatisfy((span) -> assertThat(span.toString()).contains("/customers").doesNotContain("52998224725"));
	}

	@Test
	void leavesTheHealthChecksOut() throws Exception {
		get("/actuator/health/readiness");
		get("/api/products");

		assertThat(endedSpans(2)).noneSatisfy((span) -> assertThat(span.toString()).contains("actuator"));
	}

	private void get(String path) throws Exception {
		HttpRequest request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + this.port + path))
			.header("Authorization", "Bearer " + TestIdentityProvider.tokenFor("ADMIN"))
			.build();
		assertThat(this.client.send(request, BodyHandlers.ofString()).statusCode()).isEqualTo(200);
	}

	// The one of the call that came in ends just after the answer.
	private List<SpanData> endedSpans(int expected) {
		Awaitility.await().atMost(Duration.ofSeconds(5)).until(() -> this.spans.ended.size() >= expected);
		return List.copyOf(this.spans.ended);
	}

	@TestConfiguration
	static class EndedSpans implements SpanProcessor {

		private final List<SpanData> ended = new CopyOnWriteArrayList<>();

		@Override
		public void onStart(Context parent, ReadWriteSpan span) {
		}

		@Override
		public boolean isStartRequired() {
			return false;
		}

		@Override
		public void onEnd(ReadableSpan span) {
			this.ended.add(span.toSpanData());
		}

		@Override
		public boolean isEndRequired() {
			return true;
		}

	}

}
