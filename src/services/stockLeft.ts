/**
 * What the system thinks is left, for the warnings on the selling screen.
 * It only warns: when the product is on the shelf it can be sold.
 *
 * Offline it goes on with the last numbers, less what this terminal sold.
 */
import type { StockLeft } from "@/store/api/Stock";

interface Choice {
  selected?: { id: string | number };
}
interface Sold {
  productId: number;
  quantity: number;
  is_voided?: boolean;
  customization?: Choice[];
}

/** The product itself and the parts of a meal */
export const partsOf = (
  productId: number,
  customization?: Choice[],
): number[] => [
  productId,
  ...(customization ?? [])
    .map((c) => Number(c.selected?.id))
    .filter((id) => id > 0),
];

export function takeFrom(stock: StockLeft, items: Sold[]): StockLeft {
  const next = { ...stock };
  for (const item of items) {
    if (item.is_voided) continue;
    for (const id of partsOf(item.productId, item.customization)) {
      const known = next[id];
      if (known) {
        next[id] = { ...known, left: known.left - Number(item.quantity) };
      }
    }
  }
  return next;
}

/** Text for one product, or null when there is enough or it is not counted */
export function stockLabel(stock: StockLeft, ids: number[]): string | null {
  const known = ids.map((id) => stock[id]).filter(Boolean);
  if (!known.length) return null;
  const left = Math.min(...known.map((s) => s.left));
  if (left <= 0) return "0 left in system";
  return known.some((s) => s.low) ? `Low: ${left} left` : null;
}
