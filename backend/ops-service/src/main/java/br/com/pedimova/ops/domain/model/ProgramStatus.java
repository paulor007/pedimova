package br.com.pedimova.ops.domain.model;

/**
 * How a program is, for whoever watches the platform (T15).
 */
public enum ProgramStatus {

	/** It answers, and in time. */
	UP,

	/** It answers, and takes too long. */
	SLOW,

	/** It does not answer, or says that it cannot receive calls. */
	DOWN

}
