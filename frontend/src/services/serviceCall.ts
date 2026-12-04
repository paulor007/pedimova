/** What every service call accepts. */
export type CallOptions = Readonly<{
  /**
   * Gives up the call, as React Router does when the visitor leaves a page
   * before it loads. The call then rejects with the signal's reason.
   */
  signal?: AbortSignal;
}>;

/** Why a call failed, in terms a screen can act on. */
export type ServiceErrorKind = "UNAVAILABLE";

/**
 * A call the platform could not answer. The message is written for the
 * person using the screen; the cause, when there is one, is for developers.
 */
export class ServiceError extends Error {
  readonly kind: ServiceErrorKind;

  constructor(kind: ServiceErrorKind, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "ServiceError";
    this.kind = kind;
  }
}
