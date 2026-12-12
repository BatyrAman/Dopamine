/** Validation for the owner's price and stock fields on /admin. Pure: no React, no network. */

/** Highest price a single item may have, ₸ — anything above is surely a typo (an extra zero). */
export const MAX_PRICE = 200_000;
/** Highest stock count for one item. */
export const MAX_STOCK = 10_000;

export type Parsed = { ok: true; value: number } | { ok: false; error: string };

/** Keeps digits only: "1 200 ₸" → "1200". */
const digits = (text: string) => text.replace(/[\s ₸]/g, "");

/**
 * A price typed by the owner. Gifts must cost something; packaging may be 0
 * (then the shop keeps the box price written in the code).
 */
export function parsePrice(text: string, kind: "gift" | "packaging"): Parsed {
  const t = digits(text);
  if (t === "") return { ok: false, error: "Укажите цену" };
  if (!/^\d+$/.test(t)) return { ok: false, error: "Цена — целое число в тенге" };
  const n = Number(t);
  if (kind === "gift" && n < 1) return { ok: false, error: "Подарок не может стоить 0 ₸" };
  if (n > MAX_PRICE) return { ok: false, error: `Слишком дорого: больше ${MAX_PRICE.toLocaleString("ru-RU")} ₸` };
  return { ok: true, value: n };
}

/** A stock count typed by the owner: a whole number, not negative. */
export function parseStock(text: string): Parsed {
  const t = digits(text).replace(/шт\.?$/i, "");
  if (t === "") return { ok: false, error: "Укажите количество" };
  if (/^-/.test(t)) return { ok: false, error: "Остаток не может быть меньше 0" };
  if (!/^\d+$/.test(t)) return { ok: false, error: "Остаток — целое число" };
  const n = Number(t);
  if (n > MAX_STOCK) return { ok: false, error: `Слишком много: больше ${MAX_STOCK}` };
  return { ok: true, value: n };
}

/**
 * Packaging price the customer pays for a box size: the box row's price from the
 * inventory when the owner has set one (> 0), otherwise the price written in the code.
 */
export function boxPrice(inventoryPrice: number | undefined, fallback: number): number {
  return inventoryPrice && inventoryPrice > 0 ? inventoryPrice : fallback;
}
