package br.com.pedimova.ops.domain.model;

import java.time.Duration;

/**
 * The calls a program answered in the last five minutes.
 *
 * @param calls how many
 * @param errors those that ended in an error of the program
 * @param slowest how long 95 in each 100 took at most; null when there was none
 */
public record CallNumbers(long calls, long errors, Duration slowest) {

	public static final CallNumbers NONE = new CallNumbers(0, 0, null);

	/** The part that ended in an error, from 0 to 1. */
	public double errorRate() {
		return (this.calls > 0) ? Math.min(1, (double) this.errors / this.calls) : 0;
	}

}
