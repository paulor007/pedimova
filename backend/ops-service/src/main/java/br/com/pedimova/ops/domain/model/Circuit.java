package br.com.pedimova.ops.domain.model;

/**
 * A circuit breaker (RF29): one program stops calling another that does not answer, and
 * tries it again a moment later.
 *
 * @param session the session of the lab it is of (RN28); null for the one everybody uses
 * @param state null when the origin does not say how it is
 * @param calls the last calls it judges by
 * @param failures those of them that had no good answer
 */
public record Circuit(PlatformProgram origin, PlatformProgram destination, String session, State state, int calls,
		int failures) {

	/** The circuit of a program that does not answer. */
	public static Circuit unknown(PlatformProgram origin, PlatformProgram destination) {
		return new Circuit(origin, destination, null, null, 0, 0);
	}

	/**
	 * Whether the calls go on.
	 */
	public enum State {

		/** They go on. */
		CLOSED,

		/** A few go, to see whether the other side is back. */
		HALF_OPEN,

		/** None goes. */
		OPEN

	}

}
