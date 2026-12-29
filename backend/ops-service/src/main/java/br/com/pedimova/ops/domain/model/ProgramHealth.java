package br.com.pedimova.ops.domain.model;

import java.time.Duration;

/**
 * A program and how it is (RF29).
 *
 * @param answerTime how long it took to say that it is well; null when it did not
 * @param calls what it answered lately; null when the metrics cannot be read
 */
public record ProgramHealth(PlatformProgram program, ProgramStatus status, Duration answerTime, CallNumbers calls) {

	/** From here on, an answer is a slow one. */
	static final Duration SLOW = Duration.ofSeconds(1);

	/** With fewer calls, a single slow one would speak for all of them. */
	static final int ENOUGH_CALLS = 20;

	/** Judges the program by what was found. */
	public static ProgramHealth of(PlatformProgram program, Duration answerTime, CallNumbers calls) {
		return new ProgramHealth(program, statusOf(answerTime, calls), answerTime, calls);
	}

	private static ProgramStatus statusOf(Duration answerTime, CallNumbers calls) {
		if (answerTime == null) {
			return ProgramStatus.DOWN;
		}
		boolean slowCalls = calls != null && calls.calls() >= ENOUGH_CALLS && isSlow(calls.slowest());
		return (isSlow(answerTime) || slowCalls) ? ProgramStatus.SLOW : ProgramStatus.UP;
	}

	private static boolean isSlow(Duration time) {
		return time != null && time.compareTo(SLOW) >= 0;
	}

}
