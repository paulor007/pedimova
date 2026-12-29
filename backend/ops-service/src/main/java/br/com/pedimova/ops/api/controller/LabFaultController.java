package br.com.pedimova.ops.api.controller;

import java.util.Set;

import br.com.pedimova.ops.domain.model.LabFault;
import br.com.pedimova.ops.domain.service.LabService;
import io.swagger.v3.oas.annotations.Hidden;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

/**
 * What is broken for a session of the lab, for the two programs that simulate it: the
 * payment provider and the notifications. Like the health check, it is only for the inner
 * network: it needs no token, and no route of the gateway leads here.
 */
@RestController
@Hidden
class LabFaultController {

	private final LabService labService;

	LabFaultController(LabService labService) {
		this.labService = labService;
	}

	@GetMapping("/lab/faults/{code}")
	Faults get(@PathVariable String code) {
		return new Faults(this.labService.faultsOf(code));
	}

	/** Empty for a session that is over, or that never was. */
	record Faults(Set<LabFault> faults) {

	}

}
