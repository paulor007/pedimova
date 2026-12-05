import type { IsoDateTime } from "../domain/common";
import type { SortDirection } from "../lib/sort";

/** What every service call accepts. */
export type CallOptions = Readonly<{
  /**
   * Gives up the call, as React Router does when the visitor leaves a page
   * before it loads. The call then rejects with the signal's reason.
   */
  signal?: AbortSignal;
}>;

/** Rows on each page of every list (T04 asks for 20). */
export const ROWS_PER_PAGE = 20;

/** What every list asks for, besides its own filters. */
export type ListQuery<Column extends string> = Readonly<{
  sortColumn?: Column;
  direction?: SortDirection;
  /** From 1; a page past the last one shows the last one */
  page?: number;
}>;

/** A period, such as "today": its first moment kept, its last left out. */
export type CreatedPeriod = Readonly<{
  /** Created at this moment or later */
  createdFrom?: IsoDateTime;
  /** Created before this moment, so that periods follow one another */
  createdBefore?: IsoDateTime;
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
