package br.com.pedimova.ops.api.controller;

import br.com.pedimova.ops.api.model.MonitoringModel;
import br.com.pedimova.ops.domain.service.MonitoringService;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * How the platform is now (T15, RF29). It always answers, also when half of the platform
 * does not: that is what it is for.
 */
@RestController
@RequestMapping("/ops/monitoring")
class MonitoringController {

	private final MonitoringService monitoringService;

	MonitoringController(MonitoringService monitoringService) {
		this.monitoringService = monitoringService;
	}

	@GetMapping
	MonitoringModel now() {
		return MonitoringModel.of(this.monitoringService.now());
	}

}
