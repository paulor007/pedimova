const integer = new Intl.NumberFormat("pt-BR");

/** Amount with its noun in the right number: "1 produto", "1.200 produtos". */
export function formatCount(
  count: number,
  singular: string,
  plural: string,
): string {
  return `${integer.format(count)} ${count === 1 ? singular : plural}`;
}
