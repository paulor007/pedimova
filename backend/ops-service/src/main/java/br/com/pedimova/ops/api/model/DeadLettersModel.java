package br.com.pedimova.ops.api.model;

import java.util.List;

import br.com.pedimova.ops.domain.model.DeadLetters;

/**
 * The messages that failed for good, the last one first.
 *
 * @param total how many there are, which may be more than those in the list
 */
public record DeadLettersModel(int total, List<DeadLetterModel> messages) {

	public static DeadLettersModel of(DeadLetters deadLetters) {
		return new DeadLettersModel(deadLetters.total(),
				deadLetters.shown().stream().map(DeadLetterModel::of).toList());
	}

}
