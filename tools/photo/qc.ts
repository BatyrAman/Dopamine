/**
 * Input validation and final quality control. Every check returns pass/warn/fail with a reason;
 * a single "fail" means the image is not delivered as a finished photo.
 */
import { chromaticity, deltaE, hueChroma, hueDistance, rgbToLab } from "./color";
import type { Box, Check, Plane, Rgba, Severity } from "./types";

export function verdict(checks: Check[]): Severity {
  if (checks.some((c) => c.severity === "fail")) return "fail";
  if (checks.some((c) => c.severity === "warn")) return "warn";
  return "pass";
}

function grade(value: number, warnAbove: number, failAbove: number): Severity {
  return value > failAbove ? "fail" : value > warnAbove ? "warn" : "pass";
}

/** Sharpness: variance of the Laplacian of luminance. Expects an image downscaled to ~1024px. */
export function sharpness(img: Rgba): number {
  const { width: W, height: H, data } = img;
  const L = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) L[i] = 0.2126 * data[i * 4] + 0.7152 * data[i * 4 + 1] + 0.0722 * data[i * 4 + 2];
  let sum = 0, sum2 = 0, n = 0;
  for (let y = 1; y < H - 1; y++)
    for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      const v = 4 * L[i] - L[i - 1] - L[i + 1] - L[i - W] - L[i + W];
      sum += v;
      sum2 += v * v;
      n++;
    }
  return n ? sum2 / n - (sum / n) ** 2 : 0;
}

export const LIMITS = {
  minSide: 800,
  goodSide: 1500,
  blurWarn: 60,
  blurFail: 15,
  maxClipped: 0.08,
};

/** Checks on the source photo (img should be the ~1024px preview used for statistics). */
export function validateInput(full: { width: number; height: number }, preview: Rgba): Check[] {
  const checks: Check[] = [];
  const side = Math.min(full.width, full.height);
  checks.push({
    id: "input.resolution",
    severity: side < LIMITS.minSide ? "fail" : side < LIMITS.goodSide ? "warn" : "pass",
    message: `Short side ${side}px${side < LIMITS.goodSide ? " — low for a high-resolution export" : ""}.`,
    value: side,
  });
  const s = sharpness(preview);
  checks.push({
    id: "input.sharpness",
    severity: s < LIMITS.blurFail ? "fail" : s < LIMITS.blurWarn ? "warn" : "pass",
    message: s < LIMITS.blurWarn ? "The photo looks blurred or out of focus." : "The photo is in focus.",
    value: Math.round(s),
  });
  let clipped = 0;
  const d = preview.data;
  for (let i = 0; i < d.length; i += 4) if (d[i] >= 254 && d[i + 1] >= 254 && d[i + 2] >= 254) clipped++;
  const frac = clipped / (d.length / 4);
  checks.push({
    id: "input.highlights",
    severity: frac > LIMITS.maxClipped ? "warn" : "pass",
    message: frac > LIMITS.maxClipped ? "Large blown-out highlights; detail there cannot be recovered." : "Highlights are intact.",
    value: frac,
  });
  return checks;
}

/** Interior of the product: fully opaque pixels whose neighbours `r` px away are opaque too (excludes edges). */
export function interior(alpha: Plane, r = 2): Uint8Array {
  const { width: W, height: H, data } = alpha;
  const m = new Uint8Array(W * H);
  for (let y = r; y < H - r; y++)
    for (let x = r; x < W - r; x++) {
      const i = y * W + x;
      if (data[i] >= 0.999 && data[i - r] >= 0.999 && data[i + r] >= 0.999 && data[i - r * W] >= 0.999 && data[i + r * W] >= 0.999) m[i] = 1;
    }
  return m;
}

/** Mean and 99th-percentile ΔE76 between two images over a pixel mask. */
export function colourDifference(a: Rgba, b: Rgba, mask: Uint8Array, step = 1): { mean: number; p99: number; n: number } {
  const diffs: number[] = [];
  for (let i = 0; i < mask.length; i += step) {
    if (!mask[i]) continue;
    const o = i * 4;
    diffs.push(deltaE(rgbToLab(a.data[o], a.data[o + 1], a.data[o + 2]), rgbToLab(b.data[o], b.data[o + 1], b.data[o + 2])));
  }
  if (diffs.length === 0) return { mean: 0, p99: 0, n: 0 };
  diffs.sort((x, y) => x - y);
  return { mean: diffs.reduce((s, v) => s + v, 0) / diffs.length, p99: diffs[Math.floor(diffs.length * 0.99)], n: diffs.length };
}

/**
 * Product identity in the final image: its interior must match the reference rendering of the original
 * pixels (same tone correction, same scale, no sharpening, no generation). Catches any model or compositing
 * step that repainted, moved or hallucinated over the product.
 */
export function checkProductFidelity(output: Rgba, reference: Rgba, alpha: Plane): Check[] {
  const mask = interior(alpha);
  const step = Math.max(1, Math.floor(mask.length / 400_000));
  const d = colourDifference(output, reference, mask, step);
  if (d.n < 50) return [{ id: "product.fidelity", severity: "fail", message: "Product region is too small to verify." }];
  return [
    {
      id: "product.fidelity",
      severity: d.mean > 4 || d.p99 > 20 ? "fail" : d.mean > 2.5 || d.p99 > 12 ? "warn" : "pass",
      message: `Product pixels vs original: mean ΔE ${d.mean.toFixed(2)}, p99 ${d.p99.toFixed(1)}.`,
      value: d.mean,
    },
  ];
}

/**
 * Colour accuracy of the lighting correction: how far the product's chromaticity (u′v′) and hue moved
 * between the original and the corrected product. Brightness changes are allowed and expected;
 * a white-balance fix moves chromaticity a little, anything more means the colours were changed.
 */
export function checkColourAccuracy(original: Rgba, corrected: Rgba, alpha: Plane): Check[] {
  const mask = interior(alpha);
  const step = Math.max(1, Math.floor(mask.length / 300_000));
  let duv = 0, n = 0, hue = 0, hn = 0;
  for (let i = 0; i < mask.length; i += step) {
    if (!mask[i]) continue;
    const o = i * 4;
    const ca = chromaticity(original.data[o], original.data[o + 1], original.data[o + 2]);
    const cb = chromaticity(corrected.data[o], corrected.data[o + 1], corrected.data[o + 2]);
    if (ca.y < 0.01 || cb.y < 0.01) continue; // near-black: chromaticity is noise
    duv += Math.hypot(ca.u - cb.u, ca.v - cb.v);
    n++;
    const ha = hueChroma(rgbToLab(original.data[o], original.data[o + 1], original.data[o + 2]));
    const hb = hueChroma(rgbToLab(corrected.data[o], corrected.data[o + 1], corrected.data[o + 2]));
    if (ha.chroma > 20 && hb.chroma > 20) {
      hue += hueDistance(ha.hue, hb.hue);
      hn++;
    }
  }
  const meanDuv = n ? duv / n : 0;
  const meanHue = hn ? hue / hn : 0;
  return [
    { id: "colour.chromaticity", severity: grade(meanDuv, 0.012, 0.025), message: `Mean chromaticity shift on the product: Δu′v′ ${meanDuv.toFixed(4)}.`, value: meanDuv },
    { id: "colour.hue", severity: grade(meanHue, 4, 8), message: `Mean hue shift of coloured areas: ${meanHue.toFixed(1)}°.`, value: meanHue },
  ];
}

/** Uniform scale and framing: no stretching, nothing cropped, enough negative space. */
export function checkGeometry(source: Box, placed: Box, canvas: { width: number; height: number }, minMargin: number): Check[] {
  const ratioSrc = source.w / source.h;
  const ratioOut = placed.w / placed.h;
  const distortion = Math.abs(ratioOut / ratioSrc - 1);
  const margin = Math.min(placed.x, placed.y, canvas.width - placed.x - placed.w, canvas.height - placed.y - placed.h);
  const marginFrac = margin / Math.min(canvas.width, canvas.height);
  return [
    {
      id: "geometry.proportions",
      severity: grade(distortion, 0.01, 0.02),
      message: `Product aspect ratio changed by ${(distortion * 100).toFixed(2)}%.`,
      value: distortion,
    },
    {
      id: "geometry.framing",
      severity: marginFrac < 0 ? "fail" : marginFrac < minMargin * 0.9 ? "warn" : "pass",
      message: marginFrac < 0 ? "Product is cropped by the frame." : `Smallest margin ${(marginFrac * 100).toFixed(1)}% of the frame.`,
      value: marginFrac,
    },
  ];
}

/** Upscaling a small product softens it; flag it instead of pretending to add detail. */
export function checkScale(scale: number): Check[] {
  return [
    {
      id: "product.resolution",
      severity: scale > 2 ? "fail" : scale > 1.3 ? "warn" : "pass",
      message: scale > 1 ? `Product enlarged ${scale.toFixed(2)}× from the source.` : "Product is downscaled from the source (full detail).",
      value: scale,
    },
  ];
}

/**
 * Mask quality. With a low-trust segmenter (the offline keyer) any doubt is a failure: a mask that may have
 * dropped part of the product must not produce a delivered photo.
 */
export function checkMask(softness: number, gaps: number, lowTrust = false): Check[] {
  const strict = (s: Severity): Severity => (lowTrust && s === "warn" ? "fail" : s);
  return [
    {
      id: "mask.edges",
      severity: strict(grade(softness, 0.12, 0.35)),
      message: softness > 0.12 ? "Cut-out edges are uncertain (fuzzy mask)." : "Clean cut-out edges.",
      value: softness,
    },
    {
      id: "mask.gaps",
      severity: strict(gaps > 0.08 ? "warn" : "pass"),
      message: gaps > 0.08 ? "The cut-out has deep gaps; parts of the product may be missing." : "Solid product silhouette.",
      value: gaps,
    },
  ];
}

/** Background must be exactly what the style drew (plus shadow) wherever the product is absent. */
export function checkBackground(output: Rgba, expected: Rgba, alpha: Plane): Check[] {
  let bad = 0, n = 0;
  for (let i = 0; i < alpha.data.length; i += 3) {
    if (alpha.data[i] > 0) continue;
    n++;
    const o = i * 4;
    if (Math.abs(output.data[o] - expected.data[o]) + Math.abs(output.data[o + 1] - expected.data[o + 1]) + Math.abs(output.data[o + 2] - expected.data[o + 2]) > 6) bad++;
  }
  const frac = n ? bad / n : 0;
  return [{ id: "background.clean", severity: grade(frac, 0.001, 0.01), message: `Background artifacts on ${(frac * 100).toFixed(2)}% of pixels.`, value: frac }];
}

/**
 * Lifestyle scenes: if the generator redrew the product (instead of keeping it in place), the pasted-back
 * original will not line up with the scene's lighting and edges. Measures how much it changed it.
 */
export function checkSceneAlignment(generated: Rgba, reference: Rgba, alpha: Plane): Check[] {
  const d = colourDifference(generated, reference, interior(alpha, 4), 7);
  return [
    {
      id: "scene.alignment",
      severity: d.n < 50 ? "warn" : grade(d.mean, 8, 20),
      message:
        d.mean > 8
          ? `The generator altered the product area (mean ΔE ${d.mean.toFixed(1)}); the original was pasted back, check the edges.`
          : `The generator kept the product in place (mean ΔE ${d.mean.toFixed(1)}).`,
      value: d.mean,
    },
  ];
}
