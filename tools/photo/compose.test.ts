import { describe, expect, it } from "vitest";
import { canvasSize, decontaminate, MIN_MARGIN, over, placeProduct } from "./compose";
import { checkBackground, checkColourAccuracy, checkGeometry, checkProductFidelity, checkScale } from "./qc";
import { productPhoto } from "./fixtures";
import type { Plane, Rgba } from "./types";

describe("framing", () => {
  it("builds the three export sizes", () => {
    expect(canvasSize("1:1", 2048)).toEqual({ width: 2048, height: 2048 });
    expect(canvasSize("4:5", 2048)).toEqual({ width: 1638, height: 2048 });
    expect(canvasSize("16:9", 2048)).toEqual({ width: 2048, height: 1152 });
  });

  it.each(["1:1", "4:5", "16:9"] as const)("fits a tall and a wide product in %s without stretching or cropping", (ratio) => {
    const canvas = canvasSize(ratio, 2000);
    for (const product of [{ w: 360, h: 900 }, { w: 1200, h: 300 }]) {
      const p = placeProduct(product, canvas, { fill: 0.78 });
      expect(Math.abs(p.w / p.h / (product.w / product.h) - 1)).toBeLessThan(0.01);
      const margin = Math.min(p.x, p.y, canvas.width - p.x - p.w, canvas.height - p.y - p.h) / Math.min(canvas.width, canvas.height);
      expect(margin).toBeGreaterThanOrEqual(MIN_MARGIN * 0.99);
      expect(checkGeometry({ x: 0, y: 0, ...product }, p, canvas, MIN_MARGIN).every((c) => c.severity === "pass")).toBe(true);
    }
  });

  it("caps fill so negative space always remains", () => {
    const p = placeProduct({ w: 100, h: 100 }, { width: 1000, height: 1000 }, { fill: 0.99 });
    expect(p.x).toBeGreaterThanOrEqual(60);
  });
});

describe("compositing", () => {
  it("copies opaque product pixels exactly and blends edges", () => {
    const bg: Rgba = { width: 2, height: 1, data: new Uint8ClampedArray([255, 255, 255, 255, 255, 255, 255, 255]) };
    const fg: Rgba = { width: 2, height: 1, data: new Uint8ClampedArray([10, 20, 30, 255, 0, 0, 0, 128]) };
    const out = over(bg, fg);
    expect([...out.data.slice(0, 3)]).toEqual([10, 20, 30]);
    expect(out.data[4]).toBeGreaterThan(120);
    expect(out.data[4]).toBeLessThan(135);
  });

  it("removes the old background colour from semi-transparent edge pixels", () => {
    // Observed edge pixel = 50% red product over 50% yellow table.
    const img: Rgba = { width: 1, height: 1, data: new Uint8ClampedArray([(200 + 230) / 2, (20 + 200) / 2, (30 + 80) / 2, 255]) };
    const table: Rgba = { width: 1, height: 1, data: new Uint8ClampedArray([230, 200, 80, 255]) };
    const alpha: Plane = { width: 1, height: 1, data: new Float32Array([0.5]) };
    const out = decontaminate(img, alpha, table);
    expect(Math.abs(out.data[0] - 200)).toBeLessThanOrEqual(1);
    expect(Math.abs(out.data[1] - 20)).toBeLessThanOrEqual(1);
    expect(out.data[3]).toBe(128);
  });
});

describe("quality control", () => {
  const f = productPhoto({ width: 400, height: 480, box: { x: 120, y: 120, w: 160, h: 240 } });

  it("passes an untouched product", () => {
    expect(checkProductFidelity(f.img, f.img, f.mask)[0].severity).toBe("pass");
  });

  it("fails when the product's pattern was altered (hallucination)", () => {
    const tampered = { ...f.img, data: new Uint8ClampedArray(f.img.data) };
    for (let y = 150; y < 300; y++) for (let x = 140; x < 260; x++) tampered.data.set([30, 150, 60], (y * 400 + x) * 4);
    expect(checkProductFidelity(tampered, f.img, f.mask)[0].severity).toBe("fail");
  });

  it("fails when the product's colour was shifted", () => {
    const shifted = { ...f.img, data: new Uint8ClampedArray(f.img.data) };
    for (let i = 0; i < shifted.data.length; i += 4) [shifted.data[i], shifted.data[i + 2]] = [shifted.data[i + 2], shifted.data[i]];
    expect(checkColourAccuracy(f.img, shifted, f.mask).some((c) => c.severity === "fail")).toBe(true);
  });

  it("flags stretching and enlargement", () => {
    const stretched = checkGeometry({ x: 0, y: 0, w: 100, h: 200 }, { x: 100, y: 100, w: 110, h: 200 }, { width: 1000, height: 1000 }, MIN_MARGIN);
    expect(stretched[0].severity).toBe("fail");
    expect(checkScale(2.5)[0].severity).toBe("fail");
    expect(checkScale(0.6)[0].severity).toBe("pass");
  });

  it("detects artifacts in the background", () => {
    const expected = { ...f.img, data: new Uint8ClampedArray(f.img.data) };
    const dirty = { ...f.img, data: new Uint8ClampedArray(f.img.data) };
    for (let i = 0; i < 400 * 40; i++) dirty.data[i * 4] = 0;
    expect(checkBackground(f.img, expected, f.mask)[0].severity).toBe("pass");
    expect(checkBackground(dirty, expected, f.mask)[0].severity).toBe("fail");
  });
});
