package br.com.pedimova.ops.domain.model;

/**
 * How an event stands in one of the services it goes to.
 */
public enum DeliveryStatus {

	/** The service has not said anything yet. */
	WAITING,

	/** It failed, and is going to be tried again. */
	RETRYING,

	/** The service did its part, or saw that there was nothing to do (RN14, RN24). */
	PROCESSED,

	/** It failed for good, and the message is in the dead letter queue. */
	DEAD,

	/** A person took the message out of the dead letter queue for good (RF28). */
	DISCARDED

}
