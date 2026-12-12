/** Synthetic test photos: a patterned "product" on a textured, unevenly lit backdrop, with its exact mask. */
import type { Box, Plane, Rgba } from "./types";

export function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

export interface Fixture {
  img: Rgba;
  mask: Plane;
  box: Box;
}

/**
 * A red "sock" rectangle with green crosses and white stripes (stand-ins for pattern and label text)
 * on a warm, noisy, gradient-lit table. `dim` darkens the whole scene (underexposure).
 */
export function productPhoto(opts: { width?: number; height?: number; dim?: number; box?: Box; seed?: number; extra?: Box } = {}): Fixture {
  const W = opts.width ?? 1000, H = opts.height ?? 1200;
  const box = opts.box ?? { x: 320, y: 300, w: 360, h: 560 };
  const dim = opts.dim ?? 1;
  const rand = rng(opts.seed ?? 7);
  const data = new Uint8ClampedArray(W * H * 4);
  const mask = new Float32Array(W * H);
  const inside = (b: Box, x: number, y: number) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const light = 0.75 + 0.25 * (x / W);
      let r = 196 * light + (rand() - 0.5) * 18, g = 170 * light + (rand() - 0.5) * 18, b = 140 * light + (rand() - 0.5) * 18;
      if (inside(box, x, y) || (opts.extra && inside(opts.extra, x, y))) {
        mask[i] = 1;
        const px = x - box.x, py = y - box.y;
        r = 200; g = 25; b = 30; // red knit
        if (px % 60 >= 25 && px % 60 < 35 && py % 60 >= 10 && py % 60 < 50) { r = 30; g = 150; b = 60; }
        if (py % 60 >= 25 && py % 60 < 35 && px % 60 >= 10 && px % 60 < 50) { r = 30; g = 150; b = 60; }
        if (py > box.h - 80 && py < box.h - 60 && px > 40 && px < box.w - 40) { r = 245; g = 245; b = 240; }
        r += (rand() - 0.5) * 8; g += (rand() - 0.5) * 8; b += (rand() - 0.5) * 8;
      }
      data[i * 4] = r * dim;
      data[i * 4 + 1] = g * dim;
      data[i * 4 + 2] = b * dim;
      data[i * 4 + 3] = 255;
    }
  return { img: { width: W, height: H, data }, mask: { width: W, height: H, data: mask }, box };
}

export function planeFromBoxes(width: number, height: number, boxes: Box[]): Plane {
  const data = new Float32Array(width * height);
  for (const b of boxes) for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) data[y * width + x] = 1;
  return { width, height, data };
}
