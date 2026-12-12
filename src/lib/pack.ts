/**
 * Lays gifts in a box, so the site only lets a customer pick what really fits. Gifts lie in
 * layers: the bottom first, then a layer on top of it while the box height allows. Inside a
 * layer: MaxRects packing with 90° turns and a small gap for the filler. Pure: no React.
 */

export type Box = { w: number; d: number; h: number };
export type Piece = { key: string; w: number; d: number; h: number };
export type Placed = { key: string; x: number; y: number; w: number; d: number; layer: number };
type Rect = { x: number; y: number; w: number; h: number };

/** Space between pieces and around the edges, cm. */
export const PACK_GAP = 1;

/**
 * Places every piece or returns null. Tries the order the pieces were added first, so
 * pieces already shown keep their place; then bigger-first orders that fit more.
 */
export function packBox(box: Box, pieces: Piece[], gap = PACK_GAP): Placed[] | null {
  if (pieces.some((p) => p.h > box.h)) return null;
  const area = (p: Piece) => p.w * p.d;
  const orders = [
    pieces,
    [...pieces].sort((a, b) => area(b) - area(a)),
    [...pieces].sort((a, b) => Math.max(b.w, b.d) - Math.max(a.w, a.d)),
  ];
  for (const order of orders) {
    const placed = layered(box, order, gap);
    if (placed) return placed;
  }
  return null;
}

/** Share of the box bottom the pieces of the bottom layer cover, 0–1. */
export function floorShare(box: Box, placed: Placed[]): number {
  return placed.filter((p) => p.layer === 0).reduce((s, p) => s + p.w * p.d, 0) / (box.w * box.d);
}

/** Number of layers used. */
export const layerCount = (placed: Placed[]) => placed.reduce((n, p) => Math.max(n, p.layer + 1), 0);

type Layer = { free: Rect[]; h: number };

function layered(box: Box, pieces: Piece[], gap: number): Placed[] | null {
  const layers: Layer[] = [];
  const out: Placed[] = [];
  const height = () => layers.reduce((s, l) => s + l.h, 0);
  for (const p of pieces) {
    let done = false;
    // lowest layer first; a taller piece raises its layer only if the box still closes
    for (let i = 0; i < layers.length && !done; i++) {
      const l = layers[i];
      if (height() - l.h + Math.max(l.h, p.h) > box.h) continue;
      const spot = place(l.free, p, gap);
      if (!spot) continue;
      l.free = spot.free;
      l.h = Math.max(l.h, p.h);
      out.push({ ...spot.placed, layer: i });
      done = true;
    }
    if (done) continue;
    if (height() + p.h > box.h) return null;
    const l: Layer = { free: [{ x: gap, y: gap, w: box.w - gap, h: box.d - gap }], h: p.h };
    const spot = place(l.free, p, gap);
    if (!spot) return null;
    l.free = spot.free;
    layers.push(l);
    out.push({ ...spot.placed, layer: layers.length - 1 });
  }
  return out;
}

/** Best-short-side-fit spot for one piece; pieces and free space are inflated by the gap. */
function place(free: Rect[], p: Piece, gap: number): { placed: Omit<Placed, "layer">; free: Rect[] } | null {
  let best: { r: Rect; w: number; h: number; s1: number; s2: number } | null = null;
  for (const r of free) {
    for (const [w, h] of [
      [p.w + gap, p.d + gap],
      [p.d + gap, p.w + gap],
    ]) {
      if (w > r.w + 1e-9 || h > r.h + 1e-9) continue;
      const a = r.w - w;
      const b = r.h - h;
      const s1 = Math.min(a, b);
      const s2 = Math.max(a, b);
      if (!best || s1 < best.s1 || (s1 === best.s1 && s2 < best.s2)) best = { r, w, h, s1, s2 };
    }
  }
  if (!best) return null;
  const used: Rect = { x: best.r.x, y: best.r.y, w: best.w, h: best.h };
  return {
    placed: { key: p.key, x: used.x, y: used.y, w: best.w - gap, d: best.h - gap },
    free: prune(free.flatMap((r) => split(r, used))),
  };
}

function split(r: Rect, u: Rect): Rect[] {
  if (u.x >= r.x + r.w || u.x + u.w <= r.x || u.y >= r.y + r.h || u.y + u.h <= r.y) return [r];
  const out: Rect[] = [];
  if (u.x > r.x) out.push({ x: r.x, y: r.y, w: u.x - r.x, h: r.h });
  if (u.x + u.w < r.x + r.w) out.push({ x: u.x + u.w, y: r.y, w: r.x + r.w - (u.x + u.w), h: r.h });
  if (u.y > r.y) out.push({ x: r.x, y: r.y, w: r.w, h: u.y - r.y });
  if (u.y + u.h < r.y + r.h) out.push({ x: r.x, y: u.y + u.h, w: r.w, h: r.y + r.h - (u.y + u.h) });
  return out;
}

function prune(rs: Rect[]): Rect[] {
  const inside = (a: Rect, b: Rect) => a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;
  return rs.filter((a, i) => !rs.some((b, j) => j !== i && inside(a, b) && (!inside(b, a) || j < i)));
}
