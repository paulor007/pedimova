package br.com.pedimova.provider;

import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import tools.jackson.databind.JsonNode;

import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.assertj.MvcTestResult;

import static org.assertj.core.api.Assertions.assertThat;

/*
 * The exchange of a card for a token: only the test cards get in, and no number stays.
 */
@ExtendWith(OutputCaptureExtension.class)
class CardTokenTests extends ProviderTest {

	// The browser calls it, and has no key.
	@Test
	void exchangesATestCardWithoutAKey() {
		MvcTestResult result = exchange("4111 1111 1111 1111", "12/40", "Ana Lima");

		assertThat(result).hasStatus(201);
		JsonNode token = bodyOf(result);
		assertThat(token.propertyNames()).containsExactlyInAnyOrder("token", "lastDigits");
		assertThat(token.get("token").asString()).matches("card_[0-9a-f]{32}");
		assertThat(token.get("lastDigits").asString()).isEqualTo("1111");
	}

	@ParameterizedTest
	@CsvSource({ "4111111111111112,12/40,Ana Lima,#/number", "'',12/40,Ana Lima,#/number",
			"4111111111111111,01/20,Ana Lima,#/expiry", "4111111111111111,13/40,Ana Lima,#/expiry",
			"4111111111111111,2040-12,Ana Lima,#/expiry", "4111111111111111,12/40,' ',#/holder" })
	void refusesAnythingElse(String number, String expiry, String holder, String field) {
		MvcTestResult result = exchange(number, expiry, holder);

		assertThat(result).hasStatus(422).bodyJson().extractingPath("$.errors[*].pointer").isEqualTo(List.of(field));
		assertThat(result).bodyJson().extractingPath("$.type").isEqualTo("urn:pedimova:problem:card-not-accepted");
		assertThat(this.jdbc.sql("SELECT count(*) FROM card_token").query(Integer.class).single()).isZero();
	}

	@Test
	void leavesNoNumberBehind(CapturedOutput output) throws Exception {
		String another = "4539578763621486";
		MvcTestResult refused = exchange(another, "12/40", "Ana Lima");
		exchange("4111111111111111", "12/40", "Ana Lima");
		this.mvc.post()
			.uri("/card-tokens")
			.contentType(MediaType.APPLICATION_JSON)
			.content("{\"number\":" + another)
			.exchange();

		assertThat(refused.getMvcResult().getResponse().getContentAsString()).doesNotContain(another);
		assertThat(this.jdbc.sql("SELECT row_to_json(t)::text FROM card_token t").query(String.class).list())
			.singleElement()
			.asString()
			.doesNotContain("411111")
			.doesNotContain("Ana");
		assertThat(output).doesNotContain(another).doesNotContain("4111111111111111");
	}

	private MvcTestResult exchange(String number, String expiry, String holder) {
		return this.mvc.post()
			.uri("/card-tokens")
			.contentType(MediaType.APPLICATION_JSON)
			.content(this.jsonMapper.writeValueAsString(Map.of("number", number, "expiry", expiry, "holder", holder)))
			.exchange();
	}

}
