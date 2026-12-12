/** Colour math: sRGB <-> linear, CIE Lab (D65), ΔE76, luminance. */

const TO_LINEAR = new Float32Array(256);
for (let i = 0; i < 256; i++) {
  const c = i / 255;
  TO_LINEAR[i] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

export function srgbToLinear(v8: number): number {
  return TO_LINEAR[v8 & 255];
}

/** Linear 0..1 -> sRGB 0..1 */
export function linearToSrgb(l: number): number {
  const c = l <= 0 ? 0 : l >= 1 ? 1 : l;
  return c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055;
}

/** Relative luminance (Rec. 709) of an sRGB pixel, 0..1, in gamma space (fast, for statistics). */
export function luma(r: number, g: number, b: number): number {
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

export type Lab = [number, number, number];

function f(t: number): number {
  return t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116;
}

export function rgbToLab(r: number, g: number, b: number): Lab {
  const lr = TO_LINEAR[r & 255];
  const lg = TO_LINEAR[g & 255];
  const lb = TO_LINEAR[b & 255];
  const x = (0.4124564 * lr + 0.3575761 * lg + 0.1804375 * lb) / 0.95047;
  const y = 0.2126729 * lr + 0.7151522 * lg + 0.072175 * lb;
  const z = (0.0193339 * lr + 0.119192 * lg + 0.9503041 * lb) / 1.08883;
  const fx = f(x);
  const fy = f(y);
  const fz = f(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

export function deltaE(a: Lab, b: Lab): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

/** Hue angle in degrees of a Lab colour, and its chroma. */
export function hueChroma(lab: Lab): { hue: number; chroma: number } {
  return { hue: (Math.atan2(lab[2], lab[1]) * 180) / Math.PI, chroma: Math.hypot(lab[1], lab[2]) };
}

export function hueDistance(a: number, b: number): number {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

export function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

/** CIE 1976 u'v' chromaticity (brightness-independent) and linear luminance Y of an sRGB pixel. */
export function chromaticity(r: number, g: number, b: number): { u: number; v: number; y: number } {
  const lr = TO_LINEAR[r & 255], lg = TO_LINEAR[g & 255], lb = TO_LINEAR[b & 255];
  const X = 0.4124564 * lr + 0.3575761 * lg + 0.1804375 * lb;
  const Y = 0.2126729 * lr + 0.7151522 * lg + 0.072175 * lb;
  const Z = 0.0193339 * lr + 0.119192 * lg + 0.9503041 * lb;
  const den = X + 15 * Y + 3 * Z;
  return den <= 0 ? { u: 0.1978, v: 0.4683, y: 0 } : { u: (4 * X) / den, v: (9 * Y) / den, y: Y };
}
