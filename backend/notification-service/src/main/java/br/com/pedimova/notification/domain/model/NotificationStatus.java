package br.com.pedimova.notification.domain.model;

/**
 * How an e-mail stands after its last attempt.
 */
public enum NotificationStatus {

	/** The last attempt failed, and there will be another. */
	RETRYING,
	/** The mail server took it. */
	SENT,
	/** Every attempt failed; the order went on without it (RN18). */
	FAILED

}
