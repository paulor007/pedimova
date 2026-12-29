package br.com.pedimova.ops.api.controller;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.stream.IntStream;

import br.com.pedimova.ops.FakePrograms;
import br.com.pedimova.ops.PostgresTestConfiguration;
import br.com.pedimova.ops.SecurityTestConfiguration;
import br.com.pedimova.ops.domain.model.PlatformProgram;
import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

/*
 * The sessions of the lab and their faults (RN26 to RN31). A test does not wait for half
 * an hour: it moves the session back in time.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({ PostgresTestConfiguration.class, SecurityTestConfiguration.class })
@ExtendWith(OutputCaptureExtension.class)
class LabControllerTests {

	private static final FakePrograms programs = new FakePrograms();

	@Autowired
	private MockMvcTester mvc;

	@Autowired
	private JdbcClient jdbc;

	@DynamicPropertySource
	static void addresses(DynamicPropertyRegistry registry) {
		programs.register(registry);
	}

	@AfterAll
	static void stop() {
		programs.close();
	}

	@BeforeEach
	void startEmpty() {
		programs.startWell();
		this.jdbc.sql("TRUNCATE lab_session, lab_fault").update();
	}

	@Test
	void startsASession(CapturedOutput output) {
		MvcTestResult started = this.mvc.post().uri("/ops/lab/sessions").exchange();

		// The key is in the answer, and nothing on the way may keep it.
		assertThat(started).hasStatus(HttpStatus.CREATED);
		assertThat(started.getResponse().getHeader(HttpHeaders.CACHE_CONTROL)).contains("no-store");
		String key = read(started, "$.key");
		assertThat(key).matches("[A-Za-z0-9_-]{43}");
		assertThat(this.<String>read(started, "$.session.startedBy")).isEqualTo("test-user");
		assertThat(this.<List<Object>>read(started, "$.session.faults")).isEmpty();
		assertThat(moment(started, "$.session.endsAt")).isCloseTo(Instant.now().plus(Duration.ofMinutes(30)),
				within(Duration.ofSeconds(20)));
		// Only the browser has it.
		assertThat(this.jdbc.sql("SELECT string_agg(lab_session::text, ' ') FROM lab_session")
			.query(String.class)
			.single()).doesNotContain(key);
		assertThat(output).doesNotContain(key);
	}

	// The key of a session is what the gateway knows it by, and nothing here gives it
	// again.
	@Test
	void showsTheLabToWhoHasASessionAndToWhoDoesNot() {
		String mine = start();
		start();

		assertThat(get("/ops/lab", mine)).bodyJson().isLenientlyEqualTo("""
				{"session":{"code":"%s","faults":[]},"inUse":2,"places":5,"nextPlaceAt":null}
				""".formatted(mine));
		assertThat(get("/ops/lab", mine)).body().asString().doesNotContain("key");
		assertThat(this.mvc.get().uri("/ops/lab")).bodyJson().isStrictlyEqualTo("""
				{"session":null,"inUse":2,"places":5,"nextPlaceAt":null}
				""");
		assertThat(get("/ops/lab", "lab-aaaaaaaaaaaaaaaa")).bodyJson().extractingPath("$.session").isNull();
	}

	@Test
	void hasFivePlaces() {
		List<String> codes = IntStream.range(0, 5).mapToObj((number) -> start()).toList();
		usedAgo(codes.get(2), Duration.ofMinutes(20));

		MvcTestResult refused = this.mvc.post().uri("/ops/lab/sessions").exchange();

		assertThat(refused).hasStatus(HttpStatus.CONFLICT)
			.bodyJson()
			.extractingPath("$.type")
			.isEqualTo("urn:pedimova:problem:lab-full");
		Instant tenMinutesFromNow = Instant.now().plus(Duration.ofMinutes(10));
		assertThat(moment(refused, "$.nextPlaceAt")).isCloseTo(tenMinutesFromNow, within(Duration.ofSeconds(20)));
		assertThat(moment(this.mvc.get().uri("/ops/lab").exchange(), "$.nextPlaceAt")).isCloseTo(tenMinutesFromNow,
				within(Duration.ofSeconds(20)));

		usedAgo(codes.get(2), Duration.ofMinutes(31));
		start();
		end(codes.get(0));
		start();
		assertThat(this.mvc.post().uri("/ops/lab/sessions")).hasStatus(HttpStatus.CONFLICT);
	}

	// Counted at the same time, five would become more.
	@Test
	void hasFivePlacesForThoseWhoArriveTogether() {
		try (ExecutorService visitors = Executors.newFixedThreadPool(12)) {
			List<CompletableFuture<Integer>> answers = IntStream.range(0, 12)
				.mapToObj((number) -> CompletableFuture.supplyAsync(
						() -> this.mvc.post().uri("/ops/lab/sessions").exchange().getResponse().getStatus(), visitors))
				.toList();

			assertThat(answers).extracting(CompletableFuture::join).filteredOn((status) -> status == 201).hasSize(5);
		}
	}

	@Test
	void breaksThingsOnlyForItsSession() {
		String mine = start();
		String another = start();

		assertThat(put(mine, "PROVIDER_DOWN")).hasStatusOk();
		assertThat(put(mine, "MAIL_FAILING")).hasStatusOk();
		assertThat(put(another, "CARDS_REFUSED")).hasStatusOk();

		assertThat(faultsOf(mine)).containsExactlyInAnyOrder("PROVIDER_DOWN", "MAIL_FAILING");
		assertThat(faultsOf(another)).containsExactly("CARDS_REFUSED");
		assertThat(faultsOf("lab-aaaaaaaaaaaaaaaa")).isEmpty();
	}

	@Test
	void turnsAFaultOffByItselfInTenMinutes() {
		String mine = start();
		MvcTestResult on = put(mine, "PROVIDER_SLOW");
		assertThat(moment(on, "$.faults[0].until")).isCloseTo(Instant.now().plus(Duration.ofMinutes(10)),
				within(Duration.ofSeconds(20)));

		faultsAgo(mine, Duration.ofMinutes(9));
		assertThat(faultsOf(mine)).containsExactly("PROVIDER_SLOW");
		faultsAgo(mine, Duration.ofMinutes(2));

		assertThat(faultsOf(mine)).isEmpty();
		assertThat(get("/ops/lab", mine)).bodyJson().extractingPath("$.session.faults").asArray().isEmpty();
		assertThat(put(mine, "PROVIDER_SLOW")).hasStatusOk();
		assertThat(faultsOf(mine)).containsExactly("PROVIDER_SLOW");
	}

	@Test
	void mendsOneFaultOrAllOfThem() {
		String mine = start();
		String another = start();
		List.of("PROVIDER_DOWN", "MAIL_FAILING", "CARDS_REFUSED").forEach((fault) -> put(mine, fault));
		put(another, "MAIL_FAILING");

		assertThat(send(HttpMethod.DELETE, "/ops/lab/session/faults/MAIL_FAILING", mine)).hasStatusOk();
		assertThat(faultsOf(mine)).containsExactlyInAnyOrder("PROVIDER_DOWN", "CARDS_REFUSED");
		assertThat(send(HttpMethod.DELETE, "/ops/lab/session/faults", mine)).hasStatusOk()
			.bodyJson()
			.extractingPath("$.faults")
			.asArray()
			.isEmpty();

		assertThat(faultsOf(mine)).isEmpty();
		assertThat(faultsOf(another)).containsExactly("MAIL_FAILING");
	}

	// Whatever it broke is mended with it.
	@Test
	void breaksNothingAfterItIsOver() {
		String ended = start();
		String forgotten = start();
		put(ended, "PROVIDER_DOWN");
		put(forgotten, "PROVIDER_DOWN");

		end(ended);
		usedAgo(forgotten, Duration.ofMinutes(31));

		for (String over : List.of(ended, forgotten)) {
			assertThat(faultsOf(over)).isEmpty();
			assertThat(get("/ops/lab", over)).bodyJson().extractingPath("$.session").isNull();
			assertThat(put(over, "MAIL_FAILING")).hasStatus(HttpStatus.CONFLICT)
				.bodyJson()
				.extractingPath("$.type")
				.isEqualTo("urn:pedimova:problem:lab-session-not-open");
			assertThat(faultsOf(over)).isEmpty();
		}
		assertThat(this.mvc.get().uri("/ops/lab")).bodyJson().extractingPath("$.inUse").isEqualTo(0);
	}

	// To act is to use; to look is not, or a page left open would keep its place forever.
	@Test
	void lastsLongerWhenItIsUsed() {
		String mine = start();
		usedAgo(mine, Duration.ofMinutes(29));

		Instant before = moment(get("/ops/lab", mine), "$.session.endsAt");
		assertThat(before).isBefore(Instant.now().plus(Duration.ofMinutes(2)));
		assertThat(moment(put(mine, "CARDS_REFUSED"), "$.endsAt")).isAfter(before.plus(Duration.ofMinutes(28)));
	}

	@ParameterizedTest
	@CsvSource({ "DELETE, /ops/lab/session", "PUT, /ops/lab/session/faults/PROVIDER_DOWN",
			"DELETE, /ops/lab/session/faults/PROVIDER_DOWN", "DELETE, /ops/lab/session/faults",
			"GET, /ops/lab/session/circuit" })
	void doesNothingWithoutASession(String method, String path) {
		String another = start();
		put(another, "PROVIDER_DOWN");

		assertThat(this.mvc.method(HttpMethod.valueOf(method)).uri(path)).hasStatus(HttpStatus.CONFLICT);
		assertThat(send(HttpMethod.valueOf(method), path, "lab-aaaaaaaaaaaaaaaa")).hasStatus(HttpStatus.CONFLICT);
		assertThat(faultsOf(another)).containsExactly("PROVIDER_DOWN");
	}

	@Test
	void knowsNoOtherFault() {
		assertThat(put(start(), "DATABASE_LOST")).hasStatus(HttpStatus.BAD_REQUEST);
	}

	// RN28: each session sees its own circuit, and the monitoring shows all of those that
	// are open.
	@Test
	void showsTheCircuitOfTheSession() {
		String mine = start();
		String another = start();
		String over = start();
		end(over);
		programs.circuits(PlatformProgram.PAYMENTS, """
				{"destination":"payment-provider","state":"CLOSED","calls":9,"failures":0},
				{"destination":"payment-provider","session":"%s","state":"OPEN","calls":5,"failures":5},
				{"destination":"payment-provider","session":"%s","state":"OPEN","calls":6,"failures":6}
				""".formatted(mine, over));

		assertThat(get("/ops/lab/session/circuit", mine)).bodyJson().isStrictlyEqualTo("""
				{"origin":"PAYMENTS","destination":"PAYMENT_PROVIDER","session":"%s","state":"OPEN","calls":5,
				 "failures":5}
				""".formatted(mine));
		assertThat(get("/ops/lab/session/circuit", another)).bodyJson()
			.isLenientlyEqualTo("{\"session\":\"%s\",\"state\":\"CLOSED\",\"calls\":0}".formatted(another));
		assertThat(this.mvc.get().uri("/ops/monitoring")).bodyJson()
			.extractingPath("$.circuits[?(@.origin=='PAYMENTS')].session")
			.asArray()
			.containsExactly(null, mine);
	}

	@Test
	void doesNotSayThatTheCircuitIsClosedWithoutKnowing() {
		String mine = start();
		programs.says(PlatformProgram.PAYMENTS, "/actuator/health/circuits", 503, "");

		assertThat(get("/ops/lab/session/circuit", mine)).bodyJson().extractingPath("$.state").isNull();
	}

	private String start() {
		return read(this.mvc.post().uri("/ops/lab/sessions").exchange(), "$.session.code");
	}

	private void end(String code) {
		assertThat(send(HttpMethod.DELETE, "/ops/lab/session", code)).hasStatus(HttpStatus.NO_CONTENT);
	}

	private MvcTestResult put(String code, String fault) {
		return send(HttpMethod.PUT, "/ops/lab/session/faults/" + fault, code);
	}

	private MvcTestResult get(String path, String code) {
		return send(HttpMethod.GET, path, code);
	}

	// As the gateway says whose request it is.
	private MvcTestResult send(HttpMethod method, String path, String code) {
		return this.mvc.method(method).uri(path).header("baggage", "pedimova.lab=" + code).exchange();
	}

	// As the payment provider and the notifications ask.
	private List<String> faultsOf(String code) {
		return read(this.mvc.get().uri("/lab/faults/{code}", code).exchange(), "$.faults");
	}

	private void usedAgo(String code, Duration time) {
		this.jdbc
			.sql("""
					UPDATE lab_session SET started_at = now() - interval '1 day', last_used_at = now() - :seconds * interval '1 s'
					WHERE code = :code
					""")
			.param("seconds", time.toSeconds())
			.param("code", code)
			.update();
	}

	private void faultsAgo(String code, Duration time) {
		this.jdbc.sql("UPDATE lab_fault SET until = until - :seconds * interval '1 s' WHERE session = :code")
			.param("seconds", time.toSeconds())
			.param("code", code)
			.update();
	}

	private Instant moment(MvcTestResult result, String path) {
		return Instant.parse(this.<String>read(result, path));
	}

	private <T> T read(MvcTestResult result, String path) {
		try {
			return JsonPath.read(result.getResponse().getContentAsString(), path);
		}
		catch (java.io.UnsupportedEncodingException ex) {
			throw new IllegalStateException(ex);
		}
	}

}
