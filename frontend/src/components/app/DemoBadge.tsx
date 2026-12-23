import { StatusBadge } from "../ui/StatusBadge";

/**
 * Discreet reminder that people, companies and products here are invented.
 * It speaks of the data and not of the screens: products and customers are
 * kept by the service, as they would be in use.
 */
export function DemoBadge() {
  return <StatusBadge tone="neutral">Dados fictícios</StatusBadge>;
}
