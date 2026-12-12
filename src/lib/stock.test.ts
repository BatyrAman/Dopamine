import { describe, expect, it } from "vitest";
import { applyChange, canAddMore, clampCart, type InventoryRow } from "./stock";
import { retryDelay } from "./useInventory";

const row = (id: string, stock: number, sort = 0): InventoryRow => ({
  id,
  kind: "gift",
  name_kk: id,
  name_ru: id,
  price: 100,
  stock,
  tone: "primary",
  tags: [],
  sort,
  active: true,
  w_cm: 10,
  d_cm: 10,
  h_cm: 5,
});

describe("stock", () => {
  it("cannot add more than in stock or than the box holds", () => {
    expect(canAddMore({ socks: 4 }, { socks: 4 }, "socks", 3)).toBe(false);
    expect(canAddMore({ socks: 3 }, { socks: 4 }, "socks", 1)).toBe(true);
    expect(canAddMore({ socks: 3 }, { socks: 4 }, "socks", 0)).toBe(false);
    expect(canAddMore({}, {}, "unknown", 5)).toBe(false);
  });
  it("clamps the cart when stock drops", () => {
    expect(clampCart({ socks: 3, uno: 1, cup: 2 }, { socks: 1, uno: 0, cup: 5 })).toEqual({ cart: { socks: 1, cup: 2 }, cut: ["socks", "uno"] });
    expect(clampCart({ cup: 2 }, { cup: 2 })).toEqual({ cart: { cup: 2 }, cut: [] });
  });
  it("applies realtime changes in sort order", () => {
    const rows = [row("a", 1, 1), row("b", 1, 2)];
    expect(applyChange(rows, { eventType: "UPDATE", new: row("b", 0, 2), old: {} }).map((r) => [r.id, r.stock])).toEqual([
      ["a", 1],
      ["b", 0],
    ]);
    expect(applyChange(rows, { eventType: "INSERT", new: row("c", 5, 0), old: {} }).map((r) => r.id)).toEqual(["c", "a", "b"]);
    expect(applyChange(rows, { eventType: "DELETE", new: {}, old: { id: "a" } }).map((r) => r.id)).toEqual(["b"]);
  });
  it("retries a failed load sooner first, then every 30 s", () => {
    expect([0, 1, 2, 3, 4, 10].map(retryDelay)).toEqual([2000, 4000, 8000, 16000, 30000, 30000]);
  });
});
