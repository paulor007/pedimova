import type { ProductId } from "../../../domain/ids";

/** The addresses of T11, which other screens also link to. */
export const INVENTORY_PATH = "/app/estoque";

/** The balances of the products that need stock. */
export const BELOW_MINIMUM_PATH = `${INVENTORY_PATH}?abaixo=sim`;

const TAB = "aba";
const MOVEMENTS = "movimentacoes";

export function isMovementsTab(params: URLSearchParams): boolean {
  return params.get(TAB) === MOVEMENTS;
}

/** What the address of the movements always has, besides its filters. */
export function movementsParams(): URLSearchParams {
  return new URLSearchParams({ [TAB]: MOVEMENTS });
}

/** The movements of one product, or of all. */
export function movementsPath(productId?: ProductId): string {
  const params = movementsParams();
  if (productId !== undefined) params.set("produto", productId);
  return `${INVENTORY_PATH}?${params}`;
}

/** The balances, with the window that adjusts this product already open. */
export function adjustmentPath(productId: ProductId): string {
  return `${INVENTORY_PATH}?ajustar=${productId}`;
}
