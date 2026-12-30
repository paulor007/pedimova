import { PUBLIC_DEMO } from "../../config/publicDemo";
import { StatusBadge } from "../ui/StatusBadge";

/**
 * Discreet reminder that people, companies and products here are invented.
 * It speaks of the data and not of the screens: products and customers are
 * kept by the service, as they would be in use. In the public demonstration,
 * where anybody reads what anybody types, it asks for care.
 */
export function DemoBadge() {
  return PUBLIC_DEMO ? (
    <StatusBadge tone="warning">Não use dados reais</StatusBadge>
  ) : (
    <StatusBadge tone="neutral">Dados fictícios</StatusBadge>
  );
}
