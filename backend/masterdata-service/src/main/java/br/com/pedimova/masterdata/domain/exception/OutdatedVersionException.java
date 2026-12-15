package br.com.pedimova.masterdata.domain.exception;

/**
 * A change was made over a version that is no longer the current one: someone changed the
 * record after the client read it. Accepting it would erase the other change unseen.
 */
public class OutdatedVersionException extends BusinessException {

	public OutdatedVersionException(long versionRead, long currentVersion) {
		super("The record changed after version " + versionRead + " was read; it is now at version " + currentVersion);
	}

}
