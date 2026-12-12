import { describe, expect, it } from "vitest";
import { chromaticity } from "./color";
import { productPhoto } from "./fixtures";
import { checkColourAccuracy } from "./qc";
import { applyTone, estimateTone, IDENTITY_TONE, TONE_LIMITS } from "./tone";
import type { Rgba } from "./types";

function solid(w: number, h: number, rgb: [number, number, number]): Rgba {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) data.set([...rgb, 255], i * 4);
  return { width: w, height: h, data };
}

function meanLuma(img: Rgba) {
  let s = 0;
  for (let i = 0; i < img.data.length; i += 4) s += 0.2126 * img.data[i] + 0.7152 * img.data[i + 1] + 0.0722 * img.data[i + 2];
  return s / (img.data.length / 4);
}

describe("tone", () => {
  it("identity tone leaves pixels unchanged", () => {
    const { img } = productPhoto({ width: 200, height: 240, box: { x: 60, y: 60, w: 80, h: 120 } });
    const out = applyTone(img, IDENTITY_TONE);
    let maxDiff = 0;
    for (let i = 0; i < img.data.length; i++) maxDiff = Math.max(maxDiff, Math.abs(out.data[i] - img.data[i]));
    expect(maxDiff).toBeLessThanOrEqual(1);
  });

  it("brightens an underexposed photo within the limits", () => {
    const { img } = productPhoto({ width: 300, height: 360, box: { x: 90, y: 90, w: 120, h: 180 }, dim: 0.5 });
    const t = estimateTone(img);
    expect(t.white).toBeLessThan(1);
    expect(t.white).toBeGreaterThanOrEqual(1 / TONE_LIMITS.maxWhiteGain);
    expect(meanLuma(applyTone(img, t))).toBeGreaterThan(meanLuma(img) * 1.25);
  });

  it("keeps chromaticity (hue and saturation) of a saturated red while changing brightness", () => {
    const red = solid(40, 40, [150, 20, 25]);
    const out = applyTone(red, { ...IDENTITY_TONE, white: 0.75, black: 0.05 });
    const a = chromaticity(150, 20, 25);
    const b = chromaticity(out.data[0], out.data[1], out.data[2]);
    expect(out.data[0]).toBeGreaterThan(150);
    expect(Math.hypot(a.u - b.u, a.v - b.v)).toBeLessThan(0.004);
  });

  it("removes a colour cast from neutral surfaces, with clamped gains", () => {
    const warmGrey = solid(50, 50, [160, 152, 142]);
    const t = estimateTone(warmGrey);
    expect(t.gains[2]).toBeGreaterThan(1);
    expect(t.gains[0]).toBeLessThan(1);
    for (const g of t.gains) {
      expect(g).toBeLessThanOrEqual(TONE_LIMITS.maxGain);
      expect(g).toBeGreaterThanOrEqual(TONE_LIMITS.minGain);
    }
  });

  it("never 'corrects' a deliberately coloured backdrop to grey", () => {
    const yellowPaper = solid(50, 50, [235, 205, 120]);
    expect(estimateTone(yellowPaper).gains).toEqual([1, 1, 1]);
  });

  it("passes the colour-accuracy check for its own correction of a real-looking scene", () => {
    const f = productPhoto({ width: 300, height: 360, box: { x: 90, y: 90, w: 120, h: 180 }, dim: 0.6 });
    const checks = checkColourAccuracy(f.img, applyTone(f.img, estimateTone(f.img)), f.mask);
    expect(checks.every((c) => c.severity === "pass")).toBe(true);
  });
});
