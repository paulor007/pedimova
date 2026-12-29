package br.com.pedimova.ops.domain.model;

import java.util.List;

/**
 * What is in the dead letter queues.
 *
 * @param total how many messages there are, which may be more than those shown
 * @param shown the oldest ones of each queue, the last to fail first
 */
public record DeadLetters(int total, List<DeadLetter> shown) {

	public DeadLetters {
		shown = List.copyOf(shown);
	}

}
