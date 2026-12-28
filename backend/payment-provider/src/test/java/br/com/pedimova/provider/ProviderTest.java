package br.com.pedimova.provider;

import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.AfterEach;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The provider whole, with a database of its own and the calls that every test makes.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(PostgresTestConfiguration.class)
abstract class ProviderTest {

	private static final String KEY = "Bearer payments-development-key";

	@Autowired
	protected MockMvcTester mvc;

	@Autowired
	protected JdbcClient jdbc;

	@Autowired
	protected JsonMapper jsonMapper;

	@AfterEach
	void removeEverything() {
		this.jdbc.sql("TRUNCATE card_token, charge, confirmation").update();
	}

	protected MvcTestResult put(String path, Object body) {
		return this.mvc.put()
			.uri(path)
			.header("Authorization", KEY)
			.contentType(MediaType.APPLICATION_JSON)
			.content(this.jsonMapper.writeValueAsString(body))
			.exchange();
	}

	protected MvcTestResult post(String path, Object body) {
		return this.mvc.post()
			.uri(path)
			.header("Authorization", KEY)
			.contentType(MediaType.APPLICATION_JSON)
			.content(this.jsonMapper.writeValueAsString(body))
			.exchange();
	}

	protected JsonNode bodyOf(MvcTestResult result) {
		assertThat(result).hasStatus2xxSuccessful();
		return this.jsonMapper.readTree(result.getMvcResult().getResponse().getContentAsByteArray());
	}

	protected JsonNode pix(UUID reference) {
		return bodyOf(
				put("/charges/" + reference, Map.of("method", "PIX", "amountCents", 32880, "validitySeconds", 900)));
	}

	protected String token(String number) {
		return bodyOf(post("/card-tokens", Map.of("number", number, "expiry", "12/40", "holder", "Ana Lima")))
			.get("token")
			.asString();
	}

	protected JsonNode card(UUID reference, String token) {
		return bodyOf(
				put("/charges/" + reference, Map.of("method", "CARD", "amountCents", 146350, "cardToken", token)));
	}

	protected JsonNode pay(UUID reference, boolean approved, boolean late) {
		return bodyOf(
				post("/simulation/charges/" + reference + "/payment", Map.of("approved", approved, "late", late)));
	}

}
