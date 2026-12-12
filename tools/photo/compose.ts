/**
 * Framing, shadows and compositing. Pure pixel maths; blurring is injected so these stay testable.
 */
import type { Box, Plane, Ratio, Rgba, ShadowMode } from "./types";
import type { StyleSpec } from "./styles";

export function canvasSize(ratio: Ratio, longSide: number): { width: number; height: number } {
  const [a, b] = ratio.split(":").map(Number);
  return a >= b
    ? { width: longSide, height: Math.round((longSide * b) / a) }
    : { width: Math.round((longSide * a) / b), height: longSide };
}

export interface Placement extends Box {
  scale: number;
}

export const MIN_MARGIN = 0.06;

/**
 * Uniform scale (never stretches) that fits the product to `fill` of the canvas's limiting side,
 * with at least MIN_MARGIN of empty space on every side. Flat-lay products are centred;
 * standing products sit on an imaginary floor at 84% of the height.
 */
export function placeProduct(
  product: { w: number; h: number },
  canvas: { width: number; height: number },
  opts: { fill?: number; mode?: ShadowMode } = {},
): Placement {
  const fill = Math.min(opts.fill ?? 0.78, 1 - 2 * MIN_MARGIN);
  const scale = Math.min((canvas.width * fill) / product.w, (canvas.height * fill) / product.h);
  const w = Math.max(1, Math.round(product.w * scale));
  const h = Math.max(1, Math.round(product.h * scale));
  const x = Math.round((canvas.width - w) / 2);
  let y = Math.round((canvas.height - h) / 2);
  if (opts.mode === "standing") y = Math.min(y + Math.round(canvas.height * 0.04), canvas.height - h - Math.ceil(canvas.height * MIN_MARGIN));
  return { x, y, w, h, scale };
}

export type Blur = (p: Plane, sigma: number) => Promise<Plane>;

/** Copies a plane into a bigger empty plane at (dx, dy). */
export function placePlane(src: Plane, width: number, height: number, dx: number, dy: number): Plane {
  const out = new Float32Array(width * height);
  for (let y = 0; y < src.height; y++) {
    const ty = y + dy;
    if (ty < 0 || ty >= height) continue;
    for (let x = 0; x < src.width; x++) {
      const tx = x + dx;
      if (tx < 0 || tx >= width) continue;
      out[ty * width + tx] = src.data[y * src.width + x];
    }
  }
  return { width, height, data: out };
}

/**
 * Shadow density (0..1) for a product alpha already placed on the canvas.
 * flatlay: soft drop shadow slightly below plus a tight contact shadow (light from above, slightly in front).
 * standing: an elliptical contact shadow on the floor under the product's base.
 */
export async function shadowPlane(alpha: Plane, place: Placement, mode: ShadowMode, blur: Blur, style: StyleSpec): Promise<Plane> {
  const { width: W, height: H } = alpha;
  const out = new Float32Array(W * H);
  if (mode === "none" || (style.shadow.ambient === 0 && style.shadow.contact === 0)) return { width: W, height: H, data: out };
  const size = Math.max(place.w, place.h);
  if (mode === "flatlay") {
    const ambient = await blur(shift(alpha, 0, Math.round(size * 0.025)), size * 0.04);
    const contact = await blur(shift(alpha, 0, Math.round(size * 0.006)), size * 0.008);
    for (let i = 0; i < out.length; i++)
      out[i] = 1 - (1 - ambient.data[i] * style.shadow.ambient) * (1 - contact.data[i] * style.shadow.contact);
  } else {
    const ell = new Float32Array(W * H);
    const cx = place.x + place.w / 2, cy = place.y + place.h;
    const rx = place.w * 0.48, ry = Math.max(4, place.h * 0.035);
    for (let y = Math.max(0, Math.floor(cy - ry)); y < Math.min(H, Math.ceil(cy + ry)); y++)
      for (let x = Math.max(0, Math.floor(cx - rx)); x < Math.min(W, Math.ceil(cx + rx)); x++)
        if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1) ell[y * W + x] = 1;
    const wide = await blur({ width: W, height: H, data: ell }, ry * 1.6);
    const tight = await blur({ width: W, height: H, data: ell.map((v, i) => v * (i % W > cx - rx * 0.8 && i % W < cx + rx * 0.8 ? 1 : 0)) }, ry * 0.4);
    for (let i = 0; i < out.length; i++)
      out[i] = 1 - (1 - wide.data[i] * style.shadow.ambient) * (1 - tight.data[i] * style.shadow.contact);
  }
  return { width: W, height: H, data: out };
}

function shift(p: Plane, dx: number, dy: number): Plane {
  return placePlane(p, p.width, p.height, dx, dy);
}

/** Darkens the background by the shadow density, towards the style's shadow colour (multiply-like). */
export function applyShadow(bg: Rgba, shadow: Plane, color: [number, number, number]): Rgba {
  const out = new Uint8ClampedArray(bg.data);
  for (let i = 0; i < shadow.data.length; i++) {
    const s = shadow.data[i];
    if (s <= 0) continue;
    const o = i * 4;
    for (let c = 0; c < 3; c++) out[o + c] = bg.data[o + c] * (1 - s) + ((bg.data[o + c] * color[c]) / 255) * s;
  }
  return { width: bg.width, height: bg.height, data: out };
}

/** Standard "over": product layer (straight alpha) on an opaque background. Interior pixels are copied exactly. */
export function over(bg: Rgba, fg: Rgba): Rgba {
  const out = new Uint8ClampedArray(bg.data);
  const f = fg.data;
  for (let o = 0; o < f.length; o += 4) {
    const a = f[o + 3];
    if (a === 0) continue;
    if (a === 255) {
      out[o] = f[o];
      out[o + 1] = f[o + 1];
      out[o + 2] = f[o + 2];
      continue;
    }
    const t = a / 255;
    out[o] = f[o] * t + out[o] * (1 - t);
    out[o + 1] = f[o + 1] * t + out[o + 1] * (1 - t);
    out[o + 2] = f[o + 2] * t + out[o + 2] * (1 - t);
  }
  return { width: bg.width, height: bg.height, data: out };
}

/**
 * Removes the old background's colour from semi-transparent edge pixels (colour decontamination),
 * so no halo of the table or wall survives around the product: F = (I − (1 − a)·B) / a,
 * where B is the local background colour. Pixels with a ≥ 0.98 are left untouched.
 */
export function decontaminate(img: Rgba, alpha: Plane, background: Rgba): Rgba {
  const out = new Uint8ClampedArray(img.data);
  for (let i = 0; i < alpha.data.length; i++) {
    const a = alpha.data[i];
    const o = i * 4;
    out[o + 3] = Math.round(a * 255);
    if (a >= 0.98 || a <= 0.02) continue;
    const ac = Math.max(a, 0.15);
    for (let c = 0; c < 3; c++) out[o + c] = (img.data[o + c] - (1 - ac) * background.data[o + c]) / ac;
  }
  return { width: img.width, height: img.height, data: out };
}
