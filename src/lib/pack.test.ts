import { describe, expect, it } from "vitest";
import { floorShare, layerCount, packBox, type Piece, type Placed } from "./pack";

const box = { w: 30, d: 40, h: 12 };
const pc = (key: string, w: number, d: number, h = 3): Piece => ({ key, w, d, h });

const overlaps = (a: Placed, b: Placed) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.d && b.y < a.y + a.d;

function assertValid(placed: Placed[] | null, gap = 1) {
  expect(placed).not.toBeNull();
  for (const p of placed!) {
    expect(p.x).toBeGreaterThanOrEqual(gap);
    expect(p.y).toBeGreaterThanOrEqual(gap);
    expect(p.x + p.w).toBeLessThanOrEqual(box.w);
    expect(p.y + p.d).toBeLessThanOrEqual(box.d);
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
  it("refuses what does not fit", () => {
    expect(packBox(box, [pc("big", 31, 39)])).toBeNull(); // too wide for walls + gap
    expect(packBox(box, [pc("tall", 8, 8, 13)])).toBeNull(); // taller than the box
    // 13×18 blocks, 5 cm thick: 2 a layer at most, and only 2 layers fit in 12 cm
    expect(packBox(box, Array.from({ length: 4 }, (_, i) => pc(`n${i}`, 13, 18, 5)))).not.toBeNull();
    expect(packBox(box, Array.from({ length: 9 }, (_, i) => pc(`n${i}`, 13, 18, 5)))).toBeNull();
  });
  it("keeps earlier pieces where they were when one more is added", () => {
    const first = packBox(box, [pc("a", 12, 20), pc("b", 8, 8)])!;
    const more = packBox(box, [pc("a", 12, 20), pc("b", 8, 8), pc("c", 9, 6)])!;
    expect(more.slice(0, 2)).toEqual(first);
  });
  it("puts a second layer on top when the bottom is full and the box is tall enough", () => {
    const placed = packBox(box, [pc("mosaic", 21, 21, 2), pc("bottle", 25, 7, 7), pc("notebook", 15, 21, 1.5), pc("socks", 12, 20, 3)]);
    assertValid(placed);
    expect(layerCount(placed!)).toBe(2);
    expect(placed!.find((p) => p.key === "mosaic")!.layer).toBe(0);
    // too thick to go on top of a 7 cm layer in a 12 cm box
    expect(packBox(box, [pc("mosaic", 21, 21, 2), pc("bottle", 25, 7, 7), pc("toy", 15, 12, 10)])).toBeNull();
  });
  it("measures how much of the bottom is taken", () => {
    expect(floorShare(box, [{ key: "a", x: 1, y: 1, w: 15, d: 20, layer: 0 }, { key: "b", x: 1, y: 1, w: 15, d: 20, layer: 1 }])).toBeCloseTo(0.25);
  });
});
