package br.com.pedimova.order.domain.exception;

/**
 * A change was made over a version that is no longer the current one: the order went on
 * after the person read it (RN23). Accepting it would decide over what nobody saw.
 */
public class OutdatedVersionException extends BusinessException {

	public OutdatedVersionException(long versionRead, long currentVersion) {
		super("The order changed after version " + versionRead + " was read; it is now at version " + currentVersion);
	}

}
