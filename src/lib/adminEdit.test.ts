import { describe, expect, it } from "vitest";
import { boxPrice, MAX_PRICE, parsePrice, parseStock } from "./adminEdit";

describe("parsePrice", () => {
  it("accepts whole tenge, with spaces and ₸", () => {
    expect(parsePrice("1 200 ₸", "gift")).toEqual({ ok: true, value: 1200 });
    expect(parsePrice("750", "gift")).toEqual({ ok: true, value: 750 });
  });
  it("rejects empty, fractions, letters and negatives", () => {
    for (const t of ["", "12.5", "abc", "-5"]) expect(parsePrice(t, "gift").ok).toBe(false);
  });
  it("rejects a free gift but allows free packaging", () => {
    expect(parsePrice("0", "gift").ok).toBe(false);
    expect(parsePrice("0", "packaging")).toEqual({ ok: true, value: 0 });
  });
  it("rejects a price with an extra zero", () => {
    expect(parsePrice(String(MAX_PRICE), "gift").ok).toBe(true);
    expect(parsePrice(String(MAX_PRICE + 1), "gift").ok).toBe(false);
  });
});

describe("parseStock", () => {
  it("accepts 0 and whole numbers", () => {
    expect(parseStock("0")).toEqual({ ok: true, value: 0 });
    expect(parseStock("12 шт")).toEqual({ ok: true, value: 12 });
  });
  it("rejects negatives, fractions and empty", () => {
    expect(parseStock("-1")).toMatchObject({ ok: false, error: "Остаток не может быть меньше 0" });
    expect(parseStock("1.5").ok).toBe(false);
    expect(parseStock("").ok).toBe(false);
    expect(parseStock("100000").ok).toBe(false);
  });
});

describe("boxPrice", () => {
  it("uses the inventory price when set, else the code's", () => {
    expect(boxPrice(1500, 900)).toBe(1500);
    expect(boxPrice(0, 900)).toBe(900);
    expect(boxPrice(undefined, 900)).toBe(900);
  });
});
