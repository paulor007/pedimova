import { StatusBadge } from "../../../components/ui/StatusBadge";
import { situationOf } from "../../../domain/situation";

/** Ativo or Inativo, with text besides the color. */
export function SituationBadge({ active }: { active: boolean }) {
  const { label, tone } = situationOf(active);

  return <StatusBadge tone={tone}>{label}</StatusBadge>;
}
