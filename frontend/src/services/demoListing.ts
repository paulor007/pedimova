import type { IsoDateTime } from "../domain/common";
import { isAtOrAfter } from "../lib/dates";
import { paginate, type Page } from "../lib/pagination";
import { sortRows, type SortDirection } from "../lib/sort";
import { normalizeText } from "../lib/text";
import {
  ROWS_PER_PAGE,
  type CreatedPeriod,
  type ListQuery,
} from "./serviceCall";

/*
 * What every list of the demonstration does the same way, in the place of
 * the server: filter, sort and cut one page.
 */

/** True when the search is empty or inside one of the texts (accents and case aside). */
export function textMatches(
  search: string | undefined,
  ...texts: readonly string[]
): boolean {
  const wanted = normalizeText(search ?? "");
  return (
    wanted === "" || texts.some((text) => normalizeText(text).includes(wanted))
  );
}

/** True when nothing was chosen, or the value is among the choices. */
export function oneOf<Value>(
  value: Value,
  choices: readonly Value[] | undefined,
): boolean {
  return (
    choices === undefined || choices.length === 0 || choices.includes(value)
  );
}

/** True when nothing was asked for, or the value is the one asked for. */
export function sameAs<Value>(
  value: Value,
  wanted: Value | undefined,
): boolean {
  return wanted === undefined || value === wanted;
}

/** True when the moment is in the period: its start kept, its end left out. */
export function inPeriod(
  instant: IsoDateTime,
  { createdFrom, createdBefore }: CreatedPeriod,
): boolean {
  return (
    (createdFrom === undefined || isAtOrAfter(instant, createdFrom)) &&
    (createdBefore === undefined || !isAtOrAfter(instant, createdBefore))
  );
}

/**
 * The value each column of a list sorts by. Keyed by column, so the
 * compiler asks for every column the contract offers.
 */
export type SortValues<Row, Column extends string> = Readonly<
  Record<Column, (row: Row) => string | number>
>;

/**
 * The rows in the order asked for, cut to the page asked for. Rows that tie
 * in the column asked for keep the standard order of the list: the sort is
 * stable, so sorting by the standard column first settles every tie.
 */
export function pageOf<Row, Column extends string>(
  rows: readonly Row[],
  query: ListQuery<Column>,
  sortValues: SortValues<Row, Column>,
  standard: Readonly<{ sortColumn: Column; direction: SortDirection }>,
): Page<Row> {
  const settled = sortRows(
    rows,
    sortValues[standard.sortColumn],
    standard.direction,
  );
  const sorted = sortRows(
    settled,
    sortValues[query.sortColumn ?? standard.sortColumn],
    query.direction ?? standard.direction,
  );
  return paginate(sorted, query.page ?? 1, ROWS_PER_PAGE);
}
