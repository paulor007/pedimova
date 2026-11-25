import type { FocusEvent } from "react";

export type FieldElement =
  HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

/**
 * True when focus leaves a field for a button of the same form, such as
 * "Salvar" or "Limpar". The button then decides what to show: saving checks
 * every field and clearing erases them. An error shown on this blur would push
 * the button down between press and release, and the click would be lost.
 */
export function isLeavingForFormButton(
  event: FocusEvent<FieldElement>,
): boolean {
  const next = event.relatedTarget;

  return (
    next instanceof HTMLButtonElement &&
    next.form !== null &&
    next.form === event.currentTarget.form
  );
}
