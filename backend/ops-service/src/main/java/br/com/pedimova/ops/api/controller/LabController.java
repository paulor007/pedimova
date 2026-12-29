package br.com.pedimova.ops.api.controller;

import java.util.EnumSet;

import br.com.pedimova.ops.api.model.LabModel;
import br.com.pedimova.ops.api.model.LabSessionModel;
import br.com.pedimova.ops.api.model.LabStartModel;
import br.com.pedimova.ops.api.model.MonitoringModel.CircuitModel;
import br.com.pedimova.ops.core.tracing.LabBaggage;
import br.com.pedimova.ops.domain.model.LabFault;
import br.com.pedimova.ops.domain.service.LabService;

import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * The lab (T16, RF30). The session of who asks is never in the address: it comes from the
 * key in X-Lab-Session, which the gateway turns into its code (ADR 0035).
 */
@RestController
@RequestMapping("/ops/lab")
class LabController {

	private final LabService labService;

	LabController(LabService labService) {
		this.labService = labService;
	}

	@GetMapping
	LabModel get() {
		return LabModel.of(this.labService.lab(LabBaggage.current()));
	}

	@PostMapping("/sessions")
	@ResponseStatus(HttpStatus.CREATED)
	LabStartModel start(@AuthenticationPrincipal Jwt token) {
		return LabStartModel.of(this.labService.start(PersonName.in(token)));
	}

	@DeleteMapping("/session")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void end() {
		this.labService.end(LabBaggage.current());
	}

	@PutMapping("/session/faults/{fault}")
	LabSessionModel turnOn(@PathVariable LabFault fault) {
		return LabSessionModel.of(this.labService.turnOn(LabBaggage.current(), fault));
	}

	@DeleteMapping("/session/faults/{fault}")
	LabSessionModel turnOff(@PathVariable LabFault fault) {
		return LabSessionModel.of(this.labService.turnOff(LabBaggage.current(), EnumSet.of(fault)));
	}

	// All of them at once (RN30).
	@DeleteMapping("/session/faults")
	LabSessionModel restore() {
		return LabSessionModel.of(this.labService.turnOff(LabBaggage.current(), EnumSet.allOf(LabFault.class)));
	}

	@GetMapping("/session/circuit")
	CircuitModel circuit() {
		return CircuitModel.of(this.labService.circuitOf(LabBaggage.current()));
	}

}
