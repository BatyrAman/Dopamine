/**
 * Photography styles: studio backgrounds drawn procedurally (exact, no AI artifacts possible, no service needed)
 * and the shadow strength that suits each.
 */
import { hexToRgb } from "./color";
import type { Rgba, StyleId } from "./types";

export interface StyleSpec {
  id: StyleId;
  label: string;
  /** Opacity of the wide, soft ambient shadow and of the tight contact shadow. */
  shadow: { ambient: number; contact: number; color: [number, number, number] };
  /** Procedural background. */
  background: (w: number, h: number) => Rgba;
}

/** Deterministic tiny dither so smooth gradients do not band after 8-bit/WebP encoding. */
function dither(i: number): number {
  let x = (i * 2654435761) >>> 0;
  x ^= x >>> 15;
  return ((x & 255) / 255 - 0.5) * 1.2;
}

function radial(
  w: number,
  h: number,
  center: [number, number],
  inner: string,
  outer: string,
  light: { from: [number, number]; strength: number } | null,
): Rgba {
  const a = hexToRgb(inner);
  const b = hexToRgb(outer);
  const data = new Uint8ClampedArray(w * h * 4);
  const cx = center[0] * w, cy = center[1] * h;
  const maxR = Math.hypot(Math.max(cx, w - cx), Math.max(cy, h - cy));
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let t = Math.hypot(x - cx, y - cy) / maxR;
      t = t * t * (3 - 2 * t); // smoothstep: wide even centre, gentle falloff
      if (light) {
        const lx = light.from[0] * w, ly = light.from[1] * h;
        t = Math.min(1, Math.max(0, t + light.strength * (Math.hypot(x - lx, y - ly) / Math.hypot(w, h) - 0.5)));
      }
      const i = y * w + x;
      const d = dither(i);
      const o = i * 4;
      data[o] = a[0] + (b[0] - a[0]) * t + d;
      data[o + 1] = a[1] + (b[1] - a[1]) * t + d;
      data[o + 2] = a[2] + (b[2] - a[2]) * t + d;
      data[o + 3] = 255;
    }
  return { width: w, height: h, data };
}

function solid(w: number, h: number, hex: string): Rgba {
  const [r, g, b] = hexToRgb(hex);
  const data = new Uint8ClampedArray(w * h * 4);
  for (let o = 0; o < data.length; o += 4) {
    data[o] = r;
    data[o + 1] = g;
    data[o + 2] = b;
    data[o + 3] = 255;
  }
  return { width: w, height: h, data };
}

/** Flat studio colours, so a photo letterboxed in a card of the same colour shows no seam. */
export const CREAM = "#FAF4EA";
export const PINK = "#FBE9EF";
export const LAVENDER = "#F1EDFA";

export const STYLES: Record<StyleId, StyleSpec> = {
  white: {
    id: "white",
    label: "Pure white studio (#FFFFFF, e-commerce)",
    shadow: { ambient: 0.16, contact: 0.28, color: [40, 40, 45] },
    background: (w, h) => solid(w, h, "#FFFFFF"),
  },
  cream: {
    id: "cream",
    label: "Warm cream studio",
    shadow: { ambient: 0.18, contact: 0.3, color: [92, 70, 48] },
    background: (w, h) => solid(w, h, CREAM),
  },
  pink: {
    id: "pink",
    label: "Pastel pink studio",
    shadow: { ambient: 0.18, contact: 0.3, color: [110, 50, 70] },
    background: (w, h) => solid(w, h, PINK),
  },
  lavender: {
    id: "lavender",
    label: "Soft lavender studio",
    shadow: { ambient: 0.18, contact: 0.3, color: [70, 55, 110] },
    background: (w, h) => solid(w, h, LAVENDER),
  },
  minimal: {
    id: "minimal",
    label: "Premium minimalist (warm off-white gradient)",
    shadow: { ambient: 0.2, contact: 0.3, color: [70, 52, 38] },
    background: (w, h) => radial(w, h, [0.5, 0.42], "#F7F2EB", "#E6DDD0", null),
  },
  luxury: {
    id: "luxury",
    label: "Luxury studio (charcoal, directional light)",
    shadow: { ambient: 0.45, contact: 0.6, color: [0, 0, 0] },
    background: (w, h) => radial(w, h, [0.42, 0.38], "#3B3A3C", "#151416", { from: [0.15, 0.1], strength: 0.35 }),
  },
};

export function parseStyles(list: string): StyleId[] {
  const aliases: Record<string, StyleId> = { a: "white", b: "minimal", c: "luxury" };
  return list.split(",").map((s) => {
    const k = s.trim().toLowerCase();
    const id = (aliases[k] ?? k) as StyleId;
    if (!(id in STYLES)) throw new Error(`Unknown style "${s}". Use: ${Object.keys(STYLES).join("|")}.`);
    return id;
  });
}
