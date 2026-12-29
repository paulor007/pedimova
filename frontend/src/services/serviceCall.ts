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

/**
 * Why a call failed, in terms a screen can act on:
 *
 * - UNAVAILABLE: no answer, or an answer that is not about the request, such
 *   as a server error; trying again later may work.
 * - INVALID: the API refused fields of the request; `fields` says which.
 * - OUTDATED: the record changed since it was read; read it again before
 *   changing it, so that the change of someone else is not lost.
 * - NOT_FOUND: the record of the change no longer exists.
 * - IN_USE: an order or a stock movement already used the record, which can
 *   only be deactivated (RN17); asking again never works.
 * - UNCONFIRMED: a rule refused what was asked for, such as a deletion
 *   confirmed with something that is not the code of the record; nothing
 *   changed.
 * - ALREADY_RECORDED: an earlier attempt, whose answer never came, was
 *   recorded with other values; nothing else was.
 * - FORBIDDEN: the profile of the session may not do this; the API refused
 *   it, whatever the screen showed.
 * - LAB_FULL: every place of the lab is taken (RN31); one opens by itself.
 * - LAB_ENDED: the session of the lab of this browser is over (RN29).
 * - SESSION_ENDED: the API no longer accepts the session; entering again is
 *   the way on.
 */
export type ServiceErrorKind =
  | "UNAVAILABLE"
  | "INVALID"
  | "OUTDATED"
  | "NOT_FOUND"
  | "IN_USE"
  | "UNCONFIRMED"
  | "ALREADY_RECORDED"
  | "FORBIDDEN"
  | "LAB_FULL"
  | "LAB_ENDED"
  | "SESSION_ENDED";

/**
 * A field the API refused: its path, as in address.postalCode, and the rule
 * that refused it, as in NotBlank, Size, Pattern, ValidDocument or Unique.
 * Each screen writes its own message for the field and the rule.
 */
export type FieldProblem = Readonly<{ field: string; rule: string }>;

export type ServiceErrorOptions = ErrorOptions &
  Readonly<{ fields?: readonly FieldProblem[] }>;

/**
 * A call the platform could not answer. The message is written for the
 * person using the screen; the cause, when there is one, is for developers.
 */
export class ServiceError extends Error {
  readonly kind: ServiceErrorKind;
  /** The fields the API refused, for INVALID; empty for the other kinds */
  readonly fields: readonly FieldProblem[];

  constructor(
    kind: ServiceErrorKind,
    message: string,
    options?: ServiceErrorOptions,
  ) {
    super(message, options);
    this.name = "ServiceError";
    this.kind = kind;
    this.fields = options?.fields ?? [];
  }
}
