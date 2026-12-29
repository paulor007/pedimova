package br.com.pedimova.ops.domain.service;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import static org.assertj.core.api.Assertions.assertThat;

class EventContentTests {

	private final JsonMapper json = new JsonMapper();

	@Test
	void leavesOutTheCustomerAndWhatSomeoneWrote() {
		String kept = keptOf(
				"""
						{"id":"8f7d2a34-0000-4000-8000-000000000001","type":"order.cancelled","occurredAt":"2026-12-29T12:00:00Z",
						 "order":{"id":"8f7d2a34-0000-4000-8000-000000000002","number":1042,
						 "items":[{"productId":"8f7d2a34-0000-4000-8000-000000000003","quantity":2}],"paid":true,
						 "customer":{"name":"Ana Lima","email":"ana.lima@example.com"},"totalCents":32880,"trackingCode":null,
						 "cancellationReason":"A Ana Lima desistiu"}}
						""");

		assertThat(kept).isEqualTo("{\"id\":\"8f7d2a34-0000-4000-8000-000000000001\",\"type\":\"order.cancelled\","
				+ "\"occurredAt\":\"2026-12-29T12:00:00Z\",\"order\":{\"id\":\"8f7d2a34-0000-4000-8000-000000000002\","
				+ "\"number\":1042,\"items\":[{\"productId\":\"8f7d2a34-0000-4000-8000-000000000003\",\"quantity\":2}],"
				+ "\"paid\":true,\"customer\":\"[omitido]\",\"totalCents\":32880,\"trackingCode\":null,"
				+ "\"cancellationReason\":\"[omitido]\"}}");
	}

	@Test
	void leavesOutTheTokenOfACard() {
		assertThat(keptOf("""
				{"type":"payment.requested","order":{"number":1042,"paymentMethod":"CARD","cardToken":"card_1"}}
				""")).isEqualTo("{\"type\":\"payment.requested\",\"order\":{\"number\":1042,\"paymentMethod\":\"CARD\","
				+ "\"cardToken\":\"[omitido]\"}}");
	}

	// Whoever adds a field to an event decides here whether the trail may have it.
	@Test
	void leavesOutWhatItDoesNotKnow() {
		assertThat(keptOf("""
				{"type":"order.created","who":"Ana","order":{"number":1042,"phone":"31 99999-0000",
				 "items":[{"quantity":1,"note":"para a Ana"}]},"extra":{"name":"Ana"}}
				""")).doesNotContain("Ana").doesNotContain("99999");
		assertThat(keptOf("{\"id\":{\"name\":\"Ana\"},\"product\":[\"Ana\",{\"email\":\"a@example.com\"}]}"))
			.doesNotContain("example.com");
	}

	@ParameterizedTest
	@CsvSource(delimiter = '|',
			value = { "{\"order\":{\"number\":1042}}|1042", "{\"reservation\":{\"orderNumber\":1043}}|1043",
					"{\"payment\":{\"orderNumber\":1044}}|1044", "{\"product\":{\"id\":\"x\"}}|",
					"{\"order\":{\"number\":\"x\"}}|", "[1]|" })
	void knowsTheOrderOfEachEvent(String body, Long orderNumber) {
		assertThat(EventContent.orderNumberOf(this.json.readTree(body))).isEqualTo(orderNumber);
	}

	private String keptOf(String body) {
		JsonNode kept = EventContent.withoutPersonalData(this.json.readTree(body));
		return this.json.writeValueAsString(kept);
	}

}
