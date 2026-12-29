package br.com.pedimova.notification;

import java.util.ArrayList;
import java.util.List;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import org.springframework.amqp.core.Message;
import org.springframework.amqp.rabbit.core.RabbitTemplate;

/**
 * Hears what the trail of the events is told (ADR 0032), in place of its service.
 */
public class TrailQueue {

	private static final String QUEUE = "ops.events";

	private final JsonMapper jsonMapper = new JsonMapper();

	private final RabbitTemplate reader;

	private final List<JsonNode> receipts = new ArrayList<>();

	/** Starts with nothing in the queue. */
	public TrailQueue(RabbitTemplate reader) {
		this.reader = reader;
		while (reader.receive(QUEUE) != null) {
			continue;
		}
	}

	/** What was said until now of an event, as in "inventory.orders PROCESSED". */
	public List<String> saidOf(String eventId) {
		Message message = this.reader.receive(QUEUE);
		while (message != null) {
			if ("receipt".equals(message.getMessageProperties().getType())) {
				this.receipts.add(this.jsonMapper.readTree(message.getBody()));
			}
			message = this.reader.receive(QUEUE);
		}
		return this.receipts.stream()
			.filter((receipt) -> eventId.equals(receipt.get("eventId").asString()))
			.map((receipt) -> receipt.get("queue").asString() + " " + receipt.get("status").asString()
					+ and(receipt.path("attempts")) + and(receipt.path("reason")))
			.toList();
	}

	private static String and(JsonNode value) {
		return (value.isMissingNode() || value.isNull()) ? "" : " " + value.asString();
	}

}
