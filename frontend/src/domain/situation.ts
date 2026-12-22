import type { StatusTone } from "./common";

/** Situation of a product or a customer: never deleted, only deactivated (RN17). */
export function situationOf(active: boolean): {
  label: string;
  tone: StatusTone;
} {
  return active
    ? { label: "Ativo", tone: "success" }
    : { label: "Inativo", tone: "neutral" };
}
