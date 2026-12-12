/**
 * Global, bounded lighting and colour correction: white balance, levels, mid-tone lift, shadow recovery.
 * Every operation is identical for every pixel, so it can never change the product's
 * shape, pattern or text — only exposure and colour cast. Limits keep it from drifting the product's colours.
 */
import { linearToSrgb, srgbToLinear } from "./color";
import type { Rgba } from "./types";

export interface Tone {
  /** Per-channel white-balance gains in linear light. */
  gains: [number, number, number];
  /** Levels in gamma space: input black and white points mapped to 0 and 1. */
  black: number;
  white: number;
  /** Exponent on the mid-tones (<1 brightens). */
  exponent: number;
  /** Strength of the shadow-recovery curve (0 = off). */
  shadowLift: number;
}

export const IDENTITY_TONE: Tone = { gains: [1, 1, 1], black: 0, white: 1, exponent: 1, shadowLift: 0 };

export const TONE_LIMITS = { maxGain: 1.18, minGain: 0.85, maxWhiteGain: 1.5, maxBlack: 0.06, minExponent: 0.8, maxShadowLift: 0.2 };

function percentile(hist: Uint32Array, total: number, p: number): number {
  const target = total * p;
  let acc = 0;
  for (let i = 0; i < hist.length; i++) {
    acc += hist[i];
    if (acc >= target) return i / (hist.length - 1);
  }
  return 1;
}

/** Estimates a correction from the whole frame (the scene's light), not from the product's own colours. */
export function estimateTone(img: Rgba): Tone {
  const { data } = img;
  const n = data.length / 4;
  const hist = new Uint32Array(1024);
  let nr = 0, ng = 0, nb = 0, neutral = 0;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const l = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    hist[Math.min(1023, Math.round(l * 1023))]++;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    if (mx > 0 && (mx - mn) / mx < 0.12 && l > 0.25 && l < 0.95) {
      nr += srgbToLinear(r);
      ng += srgbToLinear(g);
      nb += srgbToLinear(b);
      neutral++;
    }
  }

  // White balance only when enough near-neutral surfaces exist; a coloured backdrop is never "corrected" to grey.
  let gains: [number, number, number] = [1, 1, 1];
  if (neutral >= n * 0.03) {
    const lum = 0.2126 * nr + 0.7152 * ng + 0.0722 * nb;
    const clamp = (v: number) => Math.min(TONE_LIMITS.maxGain, Math.max(TONE_LIMITS.minGain, v));
    const g: [number, number, number] = [clamp(lum / nr), clamp(lum / ng), clamp(lum / nb)];
    if (g.some((v) => Math.abs(v - 1) > 0.02)) gains = g;
  }

  const p005 = percentile(hist, n, 0.005);
  const p10 = percentile(hist, n, 0.1);
  const p50 = percentile(hist, n, 0.5);
  const p995 = percentile(hist, n, 0.995);

  const white = p995 < 0.92 ? Math.max(p995 / 0.97, 1 / TONE_LIMITS.maxWhiteGain) : 1;
  const black = p005 > 0.04 ? Math.min(p005 - 0.02, TONE_LIMITS.maxBlack) : 0;
  const mid = (p50 - black) / (white - black);
  const exponent = mid > 0 && mid < 0.32 ? Math.max(TONE_LIMITS.minExponent, Math.log(0.4) / Math.log(mid)) : 1;
  const shadowLift = p10 < 0.12 ? Math.min(TONE_LIMITS.maxShadowLift, (0.12 - p10) * 2) : 0;
  return { gains, black, white, exponent, shadowLift };
}

/** Tone curve on gamma-space luminance (levels, mid-tone exponent, shadow lift), as a 1024-entry table. */
export function curveLut(t: Tone): Float32Array {
  const lut = new Float32Array(1024);
  for (let i = 0; i < 1024; i++) {
    let v = i / 1023;
    v = Math.min(1, Math.max(0, (v - t.black) / (t.white - t.black)));
    v = v ** t.exponent;
    lut[i] = v + t.shadowLift * v * (1 - v) * (1 - v);
  }
  return lut;
}

const TO_SRGB = new Float32Array(4097);
for (let i = 0; i <= 4096; i++) TO_SRGB[i] = linearToSrgb(i / 4096);
const fastToSrgb = (l: number) => TO_SRGB[Math.min(4096, Math.max(0, Math.round(l * 4096)))];
const srgbToLin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);

/**
 * Applies the white-balance gains per channel, then the tone curve to LUMINANCE ONLY, scaling R, G and B
 * by the same factor in linear light. This changes brightness and contrast while keeping every pixel's
 * chromaticity (hue and saturation) — so a red stays exactly that red, only better exposed.
 */
export function applyTone(img: Rgba, t: Tone): Rgba {
  const curve = curveLut(t);
  const [gr, gg, gb] = t.gains;
  const out = new Uint8ClampedArray(img.data.length);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const r = srgbToLinear(d[i]) * gr;
    const g = srgbToLinear(d[i + 1]) * gg;
    const b = srgbToLinear(d[i + 2]) * gb;
    const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    let k = 1;
    if (y > 1e-6) {
      const ys = fastToSrgb(y);
      const target = srgbToLin(curve[Math.min(1023, Math.round(ys * 1023))]);
      k = target / y;
    } else k = 0;
    let rr = r * k, gg2 = g * k, bb = b * k;
    // A channel pushed past white: scale the pixel back so it keeps its hue instead of clipping to a different one.
    const m = Math.max(rr, gg2, bb);
    if (m > 1) {
      rr /= m;
      gg2 /= m;
      bb /= m;
    }
    out[i] = Math.round(fastToSrgb(rr) * 255);
    out[i + 1] = Math.round(fastToSrgb(gg2) * 255);
    out[i + 2] = Math.round(fastToSrgb(bb) * 255);
    out[i + 3] = d[i + 3];
  }
  return { width: img.width, height: img.height, data: out };
}

export function isIdentity(t: Tone): boolean {
  return t.gains.every((g) => g === 1) && t.black === 0 && t.white === 1 && t.exponent === 1 && t.shadowLift === 0;
}
