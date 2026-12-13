/**
 * Decides whether gifts fit a box and lays them out for the picture. A gift fits if it goes into
 * the box in some position (lying flat, on its side or upright) and all gifts together take no
 * more than FILL_LIMIT of the box volume; gifts may lie on top of each other. How many gifts a
 * box holds at most is the size's own limit, checked by the builder. The picture: layers seen
 * from above, MaxRects packing with 90° turns and a small gap for the filler. Pure: no React.
 */

export type Box = { w: number; d: number; h: number };
export type Piece = { key: string; w: number; d: number; h: number };
export type Placed = { key: string; x: number; y: number; w: number; d: number; h: number; layer: number };
type Rect = { x: number; y: number; w: number; h: number };

/** Space between pieces, cm; half of it at the walls. */
export const PACK_GAP = 1;

/** Share of the box volume gifts may fill: they are not perfect blocks and need some filler. */
export const FILL_LIMIT = 0.8;

const volume = (p: { w: number; d: number; h: number }) => p.w * p.d * p.h;

/**
 * The position a piece lies in: as given if that fits, else the flattest one that does
 * (footprint inside the walls, height under the lid). Null if it fits no way.
 */
function lie(box: Box, p: Piece, gap: number): Piece | null {
  const [W, D] = [Math.max(box.w, box.d), Math.min(box.w, box.d)];
  const ways: [number, number, number][] = [
    [p.w, p.d, p.h],
    ...([[p.w, p.d, p.h], [p.w, p.h, p.d], [p.d, p.h, p.w]] as [number, number, number][]).sort((a, b) => a[2] - b[2]),
  ];
  for (const [a, b, h] of ways) {
    if (h <= box.h && Math.max(a, b) + gap <= W + 1e-9 && Math.min(a, b) + gap <= D + 1e-9) return { key: p.key, w: a, d: b, h };
  }
  return null;
}

/**
 * Lays every piece out or returns null when one does not fit the box at all or together they
 * overfill it. Tries the order the pieces were added first, so pieces already shown keep their
 * place; a bigger-first order is used only when it needs fewer layers.
 */
export function packBox(box: Box, pieces: Piece[], gap = PACK_GAP): Placed[] | null {
  const laid = pieces.map((p) => lie(box, p, gap));
  if (laid.some((p) => !p)) return null;
  if (pieces.reduce((s, p) => s + volume(p), 0) > volume(box) * FILL_LIMIT + 1e-9) return null;
  const ps = laid as Piece[];
  const area = (p: Piece) => p.w * p.d;
  const orders = [ps, [...ps].sort((a, b) => area(b) - area(a)), [...ps].sort((a, b) => Math.max(b.w, b.d) - Math.max(a.w, a.d))];
  let best: Placed[] | null = null;
  for (const order of orders) {
    const placed = layered(box, order, gap);
    if (!best || layerCount(placed) < layerCount(best)) best = placed;
  }
  return best;
}

/** Share of the box bottom the pieces of the bottom layer cover, 0–1. */
export function floorShare(box: Box, placed: Placed[]): number {
  return placed.filter((p) => p.layer === 0).reduce((s, p) => s + p.w * p.d, 0) / (box.w * box.d);
}

/** Share of the box volume the pieces take, 0–1. */
export function volumeShare(box: Box, placed: Placed[]): number {
  return placed.reduce((s, p) => s + volume(p), 0) / volume(box);
}

/** Number of layers used. */
export const layerCount = (placed: Placed[]) => placed.reduce((n, p) => Math.max(n, p.layer + 1), 0);

/** Lowest layer with room for the piece, or a new layer on top. Every piece fits an empty layer. */
function layered(box: Box, pieces: Piece[], gap: number): Placed[] {
  const layers: Rect[][] = [];
  const out: Placed[] = [];
  for (const p of pieces) {
    let i = layers.findIndex((free) => place(free, p, gap));
    if (i < 0) {
      layers.push([{ x: gap / 2, y: gap / 2, w: box.w, h: box.d }]);
      i = layers.length - 1;
    }
    const spot = place(layers[i], p, gap)!;
    layers[i] = spot.free;
    out.push({ ...spot.placed, h: p.h, layer: i });
  }
  return out;
}

/** Best-short-side-fit spot for one piece; pieces and free space are inflated by the gap. */
function place(free: Rect[], p: Piece, gap: number): { placed: Omit<Placed, "layer" | "h">; free: Rect[] } | null {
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
