package br.com.pedimova.inventory.infrastructure.masterdata;

import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.Executors;

import com.sun.net.httpserver.Headers;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;

/**
 * Stands for a service this one calls: keeps each request as it came through the network,
 * and gives the answer the test chose.
 */
final class RecordingService implements AutoCloseable {

	record Received(String method, String address, Headers headers, String body) {
	}

	record Answer(int status, Map<String, String> headers, String body, Duration delay) {

		static Answer of(int status, Map<String, String> headers, String body) {
			return new Answer(status, headers, body, Duration.ZERO);
		}

	}

	private final List<Received> received = new CopyOnWriteArrayList<>();

	private final HttpServer server;

	private volatile Answer answer = Answer.of(200, Map.of(), "");

	RecordingService() throws IOException {
		this.server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
		this.server.createContext("/", this::handle);
		this.server.setExecutor(Executors.newVirtualThreadPerTaskExecutor());
		this.server.start();
	}

	static RecordingService start() {
		try {
			return new RecordingService();
		}
		catch (IOException ex) {
			throw new IllegalStateException(ex);
		}
	}

	String address() {
		return "http://127.0.0.1:" + this.server.getAddress().getPort();
	}

	void answers(Answer next) {
		this.received.clear();
		this.answer = next;
	}

	List<Received> received() {
		return this.received;
	}

	private void handle(HttpExchange exchange) throws IOException {
		try (exchange) {
			String body = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
			this.received.add(new Received(exchange.getRequestMethod(), exchange.getRequestURI().toString(),
					exchange.getRequestHeaders(), body));
			Thread.sleep(this.answer.delay());
			this.answer.headers().forEach(exchange.getResponseHeaders()::add);
			byte[] bytes = this.answer.body().getBytes(StandardCharsets.UTF_8);
			exchange.sendResponseHeaders(this.answer.status(), (bytes.length > 0) ? bytes.length : -1);
			exchange.getResponseBody().write(bytes);
		}
		catch (InterruptedException ex) {
			Thread.currentThread().interrupt();
		}
	}

	@Override
	public void close() {
		this.server.stop(0);
	}

}
