import { describe, expect, it } from "vitest";
import { planeFromBoxes } from "./fixtures";
import { components, dilate, fillSmallHoles, gapRatio, selectSubject, tiltAngle } from "./mask";
import { PipelineError, type Plane } from "./types";

function rotatedRect(W: number, H: number, cx: number, cy: number, w: number, h: number, deg: number): Plane {
  const data = new Float32Array(W * H);
  const t = (deg * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const u = (x - cx) * c + (y - cy) * s;
      const v = -(x - cx) * s + (y - cy) * c;
      if (Math.abs(u) <= w / 2 && Math.abs(v) <= h / 2) data[y * W + x] = 1;
    }
  return { width: W, height: H, data };
}

describe("components", () => {
  it("labels separate blobs with their areas and boxes", () => {
    const { comps } = components(planeFromBoxes(50, 50, [{ x: 2, y: 2, w: 5, h: 4 }, { x: 30, y: 30, w: 10, h: 10 }]));
    expect(comps.map((c) => c.area).sort((a, b) => a - b)).toEqual([20, 100]);
    expect(comps.find((c) => c.area === 100)!.box).toEqual({ x: 30, y: 30, w: 10, h: 10 });
  });
});

describe("selectSubject", () => {
  it("keeps the product and drops a small unrelated object far away", () => {
    const m = planeFromBoxes(400, 400, [{ x: 120, y: 100, w: 150, h: 200 }, { x: 10, y: 360, w: 20, h: 20 }]);
    const s = selectSubject(m);
    expect(s.box).toEqual({ x: 120, y: 100, w: 150, h: 200 });
    expect(s.alpha.data[370 * 400 + 20]).toBe(0);
  });

  it("keeps a pair of nearby pieces together (e.g. two socks)", () => {
    const m = planeFromBoxes(400, 400, [{ x: 100, y: 100, w: 80, h: 200 }, { x: 185, y: 110, w: 80, h: 200 }]);
    expect(selectSubject(m).box).toEqual({ x: 100, y: 100, w: 165, h: 210 });
  });

  it("refuses to guess between two similar products, and follows a hint", () => {
    const m = planeFromBoxes(600, 400, [{ x: 20, y: 100, w: 150, h: 200 }, { x: 420, y: 100, w: 150, h: 200 }]);
    expect(() => selectSubject(m)).toThrow(PipelineError);
    expect(selectSubject(m, { hint: { x: 400, y: 50, w: 200, h: 300 } }).box.x).toBe(420);
  });

  it("refuses a product cut off by the frame", () => {
    const m = planeFromBoxes(400, 400, [{ x: 0, y: 100, w: 150, h: 200 }]);
    expect(() => selectSubject(m)).toThrowError(/cut off/);
  });

  it("refuses when the mask is mostly the background (failed segmentation)", () => {
    const m = planeFromBoxes(400, 400, [{ x: 20, y: 20, w: 360, h: 360 }]);
    expect(() => selectSubject(m)).toThrowError(/could not be separated/);
  });

  it("refuses an empty mask", () => {
    expect(() => selectSubject(planeFromBoxes(100, 100, []))).toThrowError(/No product/);
  });
});

describe("fillSmallHoles", () => {
  it("fills a pinhole but not a large opening", () => {
    const m = planeFromBoxes(100, 100, [{ x: 10, y: 10, w: 80, h: 80 }]);
    m.data[50 * 100 + 50] = 0;
    for (let y = 20; y < 40; y++) for (let x = 20; x < 40; x++) m.data[y * 100 + x] = 0;
    const f = fillSmallHoles(m, 10);
    expect(f.data[50 * 100 + 50]).toBe(1);
    expect(f.data[30 * 100 + 30]).toBe(0);
  });
});

describe("tiltAngle", () => {
  it("measures the tilt of a rotated rectangle", () => {
    expect(tiltAngle(rotatedRect(400, 400, 200, 200, 120, 220, 8))).toBeCloseTo(8, 0);
    expect(tiltAngle(rotatedRect(400, 400, 200, 200, 120, 220, -6))).toBeCloseTo(-6, 0);
    expect(Math.abs(tiltAngle(planeFromBoxes(200, 200, [{ x: 50, y: 40, w: 60, h: 100 }])))).toBeLessThan(0.01);
  });
});

describe("dilate", () => {
  it("grows set pixels by r in every direction", () => {
    const bin = new Uint8Array(25);
    bin[12] = 1;
    const d = dilate(bin, 5, 5, 1);
    expect([...d].filter(Boolean).length).toBe(9);
  });
});

describe("gapRatio", () => {
  it("is near zero for a solid silhouette and high when chunks were cut out of it", () => {
    const box = { x: 50, y: 50, w: 200, h: 300 };
    const solid = planeFromBoxes(300, 400, [box]);
    expect(gapRatio(solid, box)).toBeLessThan(0.01);
    const bitten = planeFromBoxes(300, 400, [box]);
    for (const [x0, y0] of [[50, 120], [150, 220], [50, 280]])
      for (let y = y0; y < y0 + 15; y++) for (let x = x0; x < x0 + 100; x++) bitten.data[y * 300 + x] = 0;
    expect(gapRatio(bitten, box)).toBeGreaterThan(0.08);
  });
});
