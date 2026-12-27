package br.com.pedimova.gateway;

import java.io.IOException;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpResponse.BodyHandlers;
import java.time.Duration;
import java.time.Instant;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;

import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The identity provider takes the call for its keys and never answers, the worst way for
 * it to fail: a token then cannot be checked, and nothing gets past the gateway.
 */
@SpringBootTest(webEnvironment = WebEnvironment.RANDOM_PORT)
@ExtendWith(OutputCaptureExtension.class)
class KeysUnavailableTests {

	private static final RecordingService masterdata = RecordingService.start();

	private static final ServerSocket silent = listen();

	@LocalServerPort
	private int port;

	@DynamicPropertySource
	static void platform(DynamicPropertyRegistry registry) {
		registry.add("pedimova.services.masterdata", masterdata::address);
		TestIdentityProvider.register(registry, "http://127.0.0.1:" + silent.getLocalPort());
	}

	@AfterAll
	static void stop() throws IOException {
		masterdata.close();
		silent.close();
	}

	@Test
	void refusesATokenItCannotCheckBeforeTheScreensGiveUp(CapturedOutput output) throws Exception {
		String token = TestIdentityProvider.tokenFor("ADMIN");
		Instant start = Instant.now();

		HttpResponse<String> answer = get("/api/products", "Bearer " + token);

		assertThat(Duration.between(start, Instant.now())).isLessThan(Duration.ofSeconds(12));
		assertThat(answer.statusCode()).isEqualTo(503);
		assertThat(answer.headers().firstValue("Content-Type")).contains("application/problem+json");
		assertThat(answer.body()).contains("The access token cannot be checked now").doesNotContain(token);
		assertThat(output).contains("An access token could not be checked").doesNotContain(token);
		assertThat(masterdata.received()).isEmpty();
	}

	@Test
	void stillAnswersWhatNeedsNoToken() throws Exception {
		assertThat(get("/api/products", null).statusCode()).isEqualTo(401);
		assertThat(get("/actuator/health/readiness", null).statusCode()).isEqualTo(200);
	}

	private HttpResponse<String> get(String path, String authorization) throws Exception {
		HttpRequest.Builder request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + this.port + path));
		if (authorization != null) {
			request.header("Authorization", authorization);
		}
		return HttpClient.newHttpClient().send(request.build(), BodyHandlers.ofString());
	}

	private static ServerSocket listen() {
		try {
			return new ServerSocket(0, 50, InetAddress.getLoopbackAddress());
		}
		catch (IOException ex) {
			throw new IllegalStateException(ex);
		}
	}

}
