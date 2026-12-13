import { describe, expect, it } from "vitest";
import { FILL_LIMIT, floorShare, layerCount, packBox, volumeShare, type Piece, type Placed } from "./pack";

const box = { w: 30, d: 40, h: 12 };
const pc = (key: string, w: number, d: number, h = 3): Piece => ({ key, w, d, h });

const overlaps = (a: Placed, b: Placed) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.d && b.y < a.y + a.d;

function assertValid(placed: Placed[] | null, bx = box, gap = 1) {
  expect(placed).not.toBeNull();
  for (const p of placed!) {
    expect(p.x).toBeGreaterThanOrEqual(gap / 2);
    expect(p.y).toBeGreaterThanOrEqual(gap / 2);
    expect(p.x + p.w).toBeLessThanOrEqual(bx.w - gap / 2 + 1e-9);
    expect(p.y + p.d).toBeLessThanOrEqual(bx.d - gap / 2 + 1e-9);
    expect(p.h).toBeLessThanOrEqual(bx.h);
  }
  placed!.forEach((a, i) => placed!.slice(i + 1).forEach((b) => a.layer === b.layer && expect(overlaps(a, b)).toBe(false)));
}

describe("packBox", () => {
  it("places pieces inside the box without overlap", () => {
    const placed = packBox(box, [pc("a", 21, 21), pc("b", 12, 8), pc("c", 25, 7), pc("d", 8, 8), pc("e", 9, 6)]);
    assertValid(placed);
    expect(placed!.map((p) => p.key).sort()).toEqual(["a", "b", "c", "d", "e"]);
  });
  it("turns a piece 90° when that is the only way it fits", () => {
    const placed = packBox(box, [pc("long", 38, 10)]);
    assertValid(placed);
    expect(placed![0]).toMatchObject({ w: 10, d: 38 });
  });
  it("lays a piece taller than the box on its side", () => {
    const placed = packBox(box, [pc("bottle", 7, 7, 25)]);
    assertValid(placed);
    expect(placed![0].h).toBe(7);
  });
  it("refuses a piece that fits the box no way", () => {
    expect(packBox(box, [pc("big", 30, 39)])).toBeNull(); // wider than the box less the gap
    expect(packBox(box, [pc("cube", 13, 13, 13)])).toBeNull(); // too tall whichever side it lies on
  });
  it("needs only half the gap at each wall", () => {
    // the real case: a 28×21 puzzle in a 22×35 box
    assertValid(packBox({ w: 22, d: 35, h: 9 }, [pc("puzzle", 28, 21, 2)]), { w: 22, d: 35, h: 9 });
  });
  it("lets gifts lie on top of each other", () => {
    const large = { w: 22, d: 35, h: 9 };
    // toy 9 cm tall, a full bottom, and UNO still goes in on top
    const pieces = [pc("tasbih", 4, 4, 2), pc("candle", 5, 5, 5), pc("toy", 16, 13, 9), pc("keychain", 7, 7, 6), pc("notebook", 21, 16, 1.5), pc("uno", 12, 9, 2)];
    const placed = packBox(large, pieces);
    assertValid(placed, large);
    expect(placed).toHaveLength(6);
    expect(layerCount(placed!)).toBeGreaterThan(1);
  });
  it("refuses what overfills the box volume", () => {
    const toy = (i: number) => pc(`toy${i}`, 16, 13, 9); // 1 872 cm³; the box holds 6 930 cm³
    const large = { w: 22, d: 35, h: 9 };
    expect(packBox(large, [0, 1].map(toy))).not.toBeNull();
    expect(packBox(large, [0, 1, 2].map(toy))).toBeNull(); // 5 616 cm³ > 80% of the box
    expect(FILL_LIMIT).toBe(0.8);
  });
  it("keeps earlier pieces where they were when one more is added", () => {
    const first = packBox(box, [pc("a", 12, 20), pc("b", 8, 8)])!;
    const more = packBox(box, [pc("a", 12, 20), pc("b", 8, 8), pc("c", 9, 6)])!;
    expect(more.slice(0, 2)).toEqual(first);
  });
  it("measures how much of the bottom and of the volume is taken", () => {
    const placed: Placed[] = [
      { key: "a", x: 1, y: 1, w: 15, d: 20, h: 6, layer: 0 },
      { key: "b", x: 1, y: 1, w: 15, d: 20, h: 6, layer: 1 },
    ];
    expect(floorShare(box, placed)).toBeCloseTo(0.25);
    expect(volumeShare(box, placed)).toBeCloseTo(0.25);
  });
});
