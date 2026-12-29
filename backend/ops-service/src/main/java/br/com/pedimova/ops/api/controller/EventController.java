package br.com.pedimova.ops.api.controller;

import java.util.Map;
import java.util.UUID;

import br.com.pedimova.ops.api.model.EventDetailModel;
import br.com.pedimova.ops.api.model.EventModel;
import br.com.pedimova.ops.api.model.PageModel;
import br.com.pedimova.ops.domain.model.DeliveryStatus;
import br.com.pedimova.ops.domain.model.EventType;
import br.com.pedimova.ops.domain.model.TrailEntry;
import br.com.pedimova.ops.domain.model.TrailFilter;
import br.com.pedimova.ops.domain.model.TrailPage;
import br.com.pedimova.ops.domain.service.TrailService;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * The trail of the events (T14, RF27). Nobody writes in it from here.
 */
@RestController
@RequestMapping("/ops/events")
class EventController {

	private static final TypeReference<Map<String, Object>> FIELDS = new TypeReference<>() {
	};

	private final TrailService trailService;

	private final JsonMapper jsonMapper;

	EventController(TrailService trailService, JsonMapper jsonMapper) {
		this.trailService = trailService;
		this.jsonMapper = jsonMapper;
	}

	// The last to happen first. status asks for the events that stand so in at least one
	// service.
	@GetMapping
	PageModel<EventModel> list(@RequestParam(required = false) Long orderNumber,
			@RequestParam(required = false) EventType type, @RequestParam(required = false) DeliveryStatus status,
			@RequestParam(defaultValue = "1") int page) {
		TrailPage found = this.trailService.list(new TrailFilter(orderNumber, type, status), page);
		return PageModel.of(found.entries().stream().map(EventModel::of).toList(), found.page(), found.total());
	}

	@GetMapping("/{id}")
	EventDetailModel get(@PathVariable UUID id) {
		TrailEntry entry = this.trailService.findOrFail(id);
		return EventDetailModel.of(entry, this.jsonMapper.readValue(entry.event().content(), FIELDS));
	}

}
