package br.com.pedimova.payment.domain.exception;

import br.com.pedimova.payment.domain.model.ProviderAttempt;

/**
 * No good answer came from the provider. Its message goes to the log and carries nothing
 * of the request.
 */
public class ProviderNotAnsweringException extends BusinessException {

	private final ProviderAttempt.Outcome outcome;

	public ProviderNotAnsweringException(ProviderAttempt.Outcome outcome, String message) {
		super("The payment provider gave no good answer: " + message);
		this.outcome = outcome;
	}

	/** What to write down of the call. */
	public ProviderAttempt.Outcome getOutcome() {
		return this.outcome;
	}

}
