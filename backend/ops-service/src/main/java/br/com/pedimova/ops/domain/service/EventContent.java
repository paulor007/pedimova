package br.com.pedimova.ops.domain.service;

import java.util.Map;
import java.util.Set;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.JsonNodeFactory;
import tools.jackson.databind.node.ObjectNode;

/**
 * The body of an event without what could tell who the customer is: the name and the
 * e-mail, the reason someone wrote to cancel an order, and the token of a card. What goes
 * on is a list of what may be kept, and not of what must be left out: a field that is new
 * in an event stays out until someone writes it here.
 */
public final class EventContent {

	/** In place of a value that was left out, for whoever reads the trail to know. */
	static final String LEFT_OUT = "[omitido]";

	private static final String EVENT = "event";

	// Each object of the events, by the name of its field, and what is kept of it.
	private static final Map<String, Set<String>> KEPT = Map.of( //
			EVENT, Set.of("id", "type", "occurredAt", "product", "order", "reservation", "payment"), //
			"product", Set.of("id", "sku", "name", "active", "minimumStock", "version"), //
			"order", Set.of("id", "number", "items", "totalCents", "paymentMethod", "trackingCode", "paid"), //
			"items", Set.of("productId", "quantity"), //
			"reservation", Set.of("orderId", "orderNumber"), //
			"payment", Set.of("id", "orderId", "orderNumber", "amountCents", "declineReason", "late"));

	private EventContent() {
	}

	/** The body, with a mark in place of each value that is not kept. */
	public static JsonNode withoutPersonalData(JsonNode body) {
		return kept(body, EVENT);
	}

	/** The number of the order the event is about, or null when there is none. */
	public static Long orderNumberOf(JsonNode body) {
		for (JsonNode number : new JsonNode[] { body.path("order").path("number"),
				body.path("reservation").path("orderNumber"), body.path("payment").path("orderNumber") }) {
			if (number.isIntegralNumber()) {
				return number.longValue();
			}
		}
		return null;
	}

	private static JsonNode kept(JsonNode value, String name) {
		if (value.isArray()) {
			ArrayNode items = JsonNodeFactory.instance.arrayNode();
			value.forEach((item) -> items.add(kept(item, name)));
			return items;
		}
		if (!value.isObject()) {
			return value;
		}
		Set<String> fields = KEPT.getOrDefault(name, Set.of());
		ObjectNode object = JsonNodeFactory.instance.objectNode();
		value.properties().forEach((field) -> {
			boolean isKept = fields.contains(field.getKey()) || field.getValue().isNull();
			object.set(field.getKey(),
					isKept ? kept(field.getValue(), field.getKey()) : JsonNodeFactory.instance.stringNode(LEFT_OUT));
		});
		return object;
	}

}
