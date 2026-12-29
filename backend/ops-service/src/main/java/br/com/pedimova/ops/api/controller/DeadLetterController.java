package br.com.pedimova.ops.api.controller;

import java.util.Objects;
import java.util.stream.Stream;

import br.com.pedimova.ops.api.model.DeadLetterCountModel;
import br.com.pedimova.ops.api.model.DeadLettersModel;
import br.com.pedimova.ops.domain.exception.DeadMessageNotFoundException;
import br.com.pedimova.ops.domain.model.EventQueue;
import br.com.pedimova.ops.domain.service.DeadLetterService;

import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * The messages that failed for good (T14, RF28): to see them, to send one back to its
 * service, and to discard one.
 */
@RestController
@RequestMapping("/ops/dead-letters")
class DeadLetterController {

	private final DeadLetterService deadLetterService;

	DeadLetterController(DeadLetterService deadLetterService) {
		this.deadLetterService = deadLetterService;
	}

	@GetMapping
	DeadLettersModel list() {
		return DeadLettersModel.of(this.deadLetterService.list());
	}

	// For the panel, which asks often and shows only the number.
	@GetMapping("/count")
	DeadLetterCountModel count() {
		return new DeadLetterCountModel(this.deadLetterService.count());
	}

	// A message is dealt with once: asked again, after an answer that never came, both
	// routes say that it is no longer there.
	@PostMapping("/{queue}/{key}/redelivery")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void sendBack(@PathVariable String queue, @PathVariable String key, @AuthenticationPrincipal Jwt token) {
		this.deadLetterService.sendBack(queueNamed(queue), key, nameIn(token));
	}

	@DeleteMapping("/{queue}/{key}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void discard(@PathVariable String queue, @PathVariable String key, @AuthenticationPrincipal Jwt token) {
		this.deadLetterService.discard(queueNamed(queue), key, nameIn(token));
	}

	private static EventQueue queueNamed(String name) {
		return EventQueue.named(name).orElseThrow(DeadMessageNotFoundException::new);
	}

	// The name of the person, as the screens show it; without one, the user name.
	private static String nameIn(Jwt token) {
		return Stream.of("name", "preferred_username")
			.map(token::getClaimAsString)
			.filter(Objects::nonNull)
			.findFirst()
			.orElse(token.getSubject());
	}

}
