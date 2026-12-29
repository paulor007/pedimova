import type { AppModuleId } from "./appNavigation";

/** Color of each module, in its cards on the panel and on its own screens. */
export const MODULE_COLOR: Record<AppModuleId, string> = {
  dashboard: "var(--color-accent)",
  orders: "var(--color-domain-orders)",
  customers: "var(--color-domain-masterdata)",
  products: "var(--color-domain-masterdata)",
  inventory: "var(--color-domain-inventory)",
  payments: "var(--color-domain-payments)",
  events: "var(--color-domain-platform)",
  monitoring: "var(--color-domain-platform)",
  lab: "var(--color-domain-platform)",
};
