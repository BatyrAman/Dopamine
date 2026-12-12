/** Stock rules shared by the builder and the admin page. Pure: no React, no network. */

export type Tone = "primary" | "violet" | "mint" | "sun" | "sky";

/** A row of public.inventory_items. */
export type InventoryRow = {
  id: string;
  kind: "gift" | "packaging";
  name_kk: string;
  name_ru: string;
  price: number;
  stock: number;
  tone: Tone;
  tags: string[];
  sort: number;
  active: boolean;
  /** cm as it lies in the box; for boxes, the inner size */
  w_cm: number;
  d_cm: number;
  h_cm: number;
};

export type Cart = Record<string, number>;

/** How many more of `id` can go into the cart: limited by stock and by free places in the box. */
export function canAddMore(cart: Cart, stock: Record<string, number>, id: string, boxFree: number): boolean {
  return boxFree > 0 && (cart[id] ?? 0) < (stock[id] ?? 0);
}

/**
 * Trims the cart to what is in stock (stock can drop while the customer is choosing).
 * Returns the new cart and the ids that were cut.
 */
export function clampCart(cart: Cart, stock: Record<string, number>): { cart: Cart; cut: string[] } {
  const next: Cart = {};
  const cut: string[] = [];
  for (const [id, qty] of Object.entries(cart)) {
    const max = stock[id] ?? 0;
    if (qty > max) cut.push(id);
    if (Math.min(qty, max) > 0) next[id] = Math.min(qty, max);
  }
  return { cart: next, cut };
}

/** Applies one realtime change to the list, keeping the admin's sort order. */
export function applyChange(rows: InventoryRow[], change: { eventType: string; new: Partial<InventoryRow>; old: Partial<InventoryRow> }): InventoryRow[] {
  if (change.eventType === "DELETE") return rows.filter((r) => r.id !== change.old.id);
  const row = change.new as InventoryRow;
  const rest = rows.filter((r) => r.id !== row.id);
  return [...rest, row].sort((a, b) => a.sort - b.sort || a.id.localeCompare(b.id));
}
