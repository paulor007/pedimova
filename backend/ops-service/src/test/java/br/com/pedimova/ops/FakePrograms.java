package br.com.pedimova.ops;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.Executors;

import br.com.pedimova.ops.domain.model.PlatformProgram;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;

import org.springframework.test.context.DynamicPropertyRegistry;

/**
 * The programs of the platform and Prometheus, as this service sees them over the
 * network: each one at an address of its own, saying what the test chose.
 */
public final class FakePrograms implements AutoCloseable {

	private static final String PROMETHEUS = "prometheus";

	private final Map<String, HttpServer> servers = new ConcurrentHashMap<>();

	private final Map<String, Answer> answers = new ConcurrentHashMap<>();

	private final List<String> asked = new CopyOnWriteArrayList<>();

	public FakePrograms() {
		for (PlatformProgram program : PlatformProgram.values()) {
			this.servers.put(program.programName(), serverOf(program.programName()));
		}
		this.servers.put(PROMETHEUS, serverOf(PROMETHEUS));
	}

	/** Tells the service where each one is. */
	public void register(DynamicPropertyRegistry registry) {
		for (PlatformProgram program : PlatformProgram.values()) {
			String key = program.name().toLowerCase().replace('_', '-');
			registry.add("pedimova.monitoring.programs." + key, () -> addressOf(program.programName()));
		}
		registry.add("pedimova.monitoring.prometheus", () -> addressOf(PROMETHEUS));
	}

	/** Every program well, with closed circuits, and Prometheus with no number. */
	public void startWell() {
		this.asked.clear();
		this.answers.clear();
		for (PlatformProgram program : PlatformProgram.values()) {
			says(program, "/actuator/health/readiness", 200, "{\"status\":\"UP\"}");
		}
		circuit(PlatformProgram.ORDERS, "masterdata-service", "CLOSED", 0, 0);
		circuit(PlatformProgram.PAYMENTS, "payment-provider", "CLOSED", 0, 0);
	}

	public void says(PlatformProgram program, String route, int status, String body) {
		this.answers.put(program.programName() + route, new Answer(status, body, Duration.ZERO));
	}

	public void takes(PlatformProgram program, Duration delay) {
		this.answers.computeIfPresent(program.programName() + "/actuator/health/readiness",
				(route, answer) -> new Answer(answer.status(), answer.body(), delay));
	}

	public void circuit(PlatformProgram program, String destination, String state, int calls, int failures) {
		circuits(program, "{\"destination\":\"%s\",\"state\":\"%s\",\"calls\":%d,\"failures\":%d}"
			.formatted(destination, state, calls, failures));
	}

	/** Its circuits, as it says them, one after the other. */
	public void circuits(PlatformProgram program, String circuits) {
		says(program, "/actuator/health/circuits", 200, """
				{"status":"UP","components":{"circuitBreakers":{"status":"UP","details":{"circuits":[%s]}}}}
				""".formatted(circuits));
	}

	/** What Prometheus answers to a query, with samples such as {"job":"gateway"} 12. */
	public void metric(String query, String... samples) {
		StringBuilder result = new StringBuilder();
		for (int index = 0; index < samples.length; index += 2) {
			result.append((index > 0) ? "," : "")
				.append("{\"metric\":%s,\"value\":[1798545600.1,\"%s\"]}".formatted(samples[index],
						samples[index + 1]));
		}
		this.answers.put(PROMETHEUS + query, new Answer(200,
				"{\"status\":\"success\",\"data\":{\"resultType\":\"vector\",\"result\":[%s]}}".formatted(result),
				Duration.ZERO));
	}

	public void prometheusSays(String query, int status, String body) {
		this.answers.put(PROMETHEUS + query, new Answer(status, body, Duration.ZERO));
	}

	/** What was asked, as in gateway/actuator/health/readiness. */
	public List<String> asked() {
		return this.asked;
	}

	private String addressOf(String name) {
		return "http://127.0.0.1:" + this.servers.get(name).getAddress().getPort();
	}

	private HttpServer serverOf(String name) {
		try {
			HttpServer server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
			server.createContext("/", (exchange) -> answer(name, exchange));
			server.setExecutor(Executors.newVirtualThreadPerTaskExecutor());
			server.start();
			return server;
		}
		catch (IOException ex) {
			throw new UncheckedIOException(ex);
		}
	}

	private void answer(String name, HttpExchange exchange) throws IOException {
		try (exchange) {
			String query = exchange.getRequestURI().getRawQuery();
			String question = name
					+ ((query != null) ? URLDecoder.decode(query.replaceFirst("^query=", ""), StandardCharsets.UTF_8)
							: exchange.getRequestURI().getPath());
			this.asked.add(question);
			Answer answer = this.answers.getOrDefault(question,
					PROMETHEUS.equals(name)
							? new Answer(200, "{\"status\":\"success\",\"data\":{\"result\":[]}}", Duration.ZERO)
							: new Answer(404, "", Duration.ZERO));
			Thread.sleep(answer.delay());
			byte[] body = answer.body().getBytes(StandardCharsets.UTF_8);
			exchange.getResponseHeaders().add("Content-Type", "application/json");
			exchange.sendResponseHeaders(answer.status(), (body.length > 0) ? body.length : -1);
			exchange.getResponseBody().write(body);
		}
		catch (InterruptedException ex) {
			Thread.currentThread().interrupt();
		}
	}

	@Override
	public void close() {
		this.servers.values().forEach((server) -> server.stop(0));
	}

	private record Answer(int status, String body, Duration delay) {

	}

}
