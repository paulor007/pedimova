package br.com.pedimova.ops.domain.service;

import java.time.Duration;
import java.util.List;
import java.util.Optional;

import br.com.pedimova.ops.domain.model.Circuit;
import br.com.pedimova.ops.domain.model.PlatformProgram;

/**
 * Asks a program how it is.
 */
public interface ProgramProbe {

	/**
	 * How long the program took to say that it can receive calls; empty when it did not
	 * say so.
	 */
	Optional<Duration> answerTimeOf(PlatformProgram program);

	/** The circuits the program has; empty when it does not answer. */
	Optional<List<Circuit>> circuitsOf(PlatformProgram program);

}
