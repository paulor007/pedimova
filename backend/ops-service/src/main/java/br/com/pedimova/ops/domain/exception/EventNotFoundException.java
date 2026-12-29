package br.com.pedimova.ops.domain.exception;

import java.util.UUID;

public class EventNotFoundException extends NotFoundException {

	public EventNotFoundException(UUID id) {
		super("There is no event with id " + id);
	}

}
