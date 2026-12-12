/**
 * Mask analysis: connected components, choosing the product among detected objects,
 * hole filling, bounding boxes and the tilt of the product (minimum-area rectangle).
 * Pure functions over Plane; no I/O.
 */
import { PipelineError, type Box, type Check, type Plane } from "./types";

export interface Component {
  label: number;
  area: number;
  box: Box;
}

/** 4-connected components of alpha > threshold. labels[i] = component index or -1. */
export function components(alpha: Plane, threshold = 0.5): { labels: Int32Array; comps: Component[] } {
  const { width: W, height: H, data } = alpha;
  const labels = new Int32Array(W * H).fill(-1);
  const comps: Component[] = [];
  const stack = new Int32Array(W * H);
  for (let start = 0; start < W * H; start++) {
    if (labels[start] !== -1 || data[start] <= threshold) continue;
    const label = comps.length;
    let sp = 0;
    stack[sp++] = start;
    labels[start] = label;
    let area = 0;
    let x0 = W, y0 = H, x1 = -1, y1 = -1;
    while (sp > 0) {
      const p = stack[--sp];
      area++;
      const x = p % W;
      const y = (p - x) / W;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (x > 0 && labels[p - 1] === -1 && data[p - 1] > threshold) { labels[p - 1] = label; stack[sp++] = p - 1; }
      if (x < W - 1 && labels[p + 1] === -1 && data[p + 1] > threshold) { labels[p + 1] = label; stack[sp++] = p + 1; }
      if (y > 0 && labels[p - W] === -1 && data[p - W] > threshold) { labels[p - W] = label; stack[sp++] = p - W; }
      if (y < H - 1 && labels[p + W] === -1 && data[p + W] > threshold) { labels[p + W] = label; stack[sp++] = p + W; }
    }
    comps.push({ label, area, box: { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 } });
  }
  return { labels, comps };
}

function boxGap(a: Box, b: Box): number {
  const dx = Math.max(0, Math.max(a.x, b.x) - Math.min(a.x + a.w, b.x + b.w));
  const dy = Math.max(0, Math.max(a.y, b.y) - Math.min(a.y + a.h, b.y + b.h));
  return Math.hypot(dx, dy);
}

export function unionBox(boxes: Box[]): Box {
  const x0 = Math.min(...boxes.map((b) => b.x));
  const y0 = Math.min(...boxes.map((b) => b.y));
  const x1 = Math.max(...boxes.map((b) => b.x + b.w));
  const y1 = Math.max(...boxes.map((b) => b.y + b.h));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

function overlap(a: Box, b: Box): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

export interface Cluster {
  comps: Component[];
  area: number;
  box: Box;
}

/** Groups components that lie close together (e.g. the two socks of a pair, a label next to the product). */
export function clusterComponents(comps: Component[], maxGap: number): Cluster[] {
  const parent = comps.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < comps.length; i++)
    for (let j = i + 1; j < comps.length; j++)
      if (boxGap(comps[i].box, comps[j].box) <= maxGap) parent[find(i)] = find(j);
  const groups = new Map<number, Component[]>();
  comps.forEach((c, i) => {
    const r = find(i);
    groups.set(r, [...(groups.get(r) ?? []), c]);
  });
  return [...groups.values()]
    .map((cs) => ({ comps: cs, area: cs.reduce((s, c) => s + c.area, 0), box: unionBox(cs.map((c) => c.box)) }))
    .sort((a, b) => b.area - a.area);
}

export interface SubjectOptions {
  /** Box (in alpha's pixel space) around the wanted product, for photos with several objects. */
  hint?: Box;
}

export interface Subject {
  alpha: Plane;
  box: Box;
  area: number;
  checks: Check[];
}

/**
 * Keeps only the product in the mask. Refuses (PipelineError) when there is no product,
 * when several products of similar size compete and no hint was given, or when the frame cuts the product.
 */
export function selectSubject(alpha: Plane, opts: SubjectOptions = {}): Subject {
  const { width: W, height: H } = alpha;
  const N = W * H;
  const { labels, comps } = components(alpha);
  const significant = comps.filter((c) => c.area >= N * 0.0005);
  if (significant.length === 0 || significant[0] === undefined)
    throw new PipelineError("no_subject", "No product was detected in the photo.");
  const clusters = clusterComponents(significant, Math.hypot(W, H) * 0.03);
  const checks: Check[] = [];

  let chosen = clusters[0];
  if (opts.hint) {
    const hint = opts.hint;
    chosen = [...clusters].sort((a, b) => overlap(b.box, hint) - overlap(a.box, hint))[0];
    if (overlap(chosen.box, hint) === 0) throw new PipelineError("hint_miss", "The hint box does not cover any detected object.");
  } else if (clusters.length > 1 && clusters[1].area >= chosen.area * 0.4) {
    throw new PipelineError(
      "ambiguous_subject",
      `Found ${clusters.length} separate objects of similar size; pass --hint x,y,w,h to choose the product.`,
    );
  }
  if (chosen.area < N * 0.01) throw new PipelineError("subject_too_small", "The product covers under 1% of the photo.");
  if (chosen.area > N * 0.6)
    throw new PipelineError(
      "background_not_separated",
      "The mask covers most of the photo: the background could not be separated from the product (textured or uneven backdrop for this segmenter).",
    );
  if (clusters.length > 1)
    checks.push({ id: "subject.others", severity: "pass", message: `Ignored ${clusters.length - 1} other object(s) in the frame.` });

  // Frame cut: product pixels lying on the image border.
  const keep = new Set(chosen.comps.map((c) => c.label));
  const b = chosen.box;
  let borderRun = 0;
  for (let x = b.x; x < b.x + b.w; x++) {
    if (keep.has(labels[x])) borderRun++;
    if (keep.has(labels[(H - 1) * W + x])) borderRun++;
  }
  for (let y = b.y; y < b.y + b.h; y++) {
    if (keep.has(labels[y * W])) borderRun++;
    if (keep.has(labels[y * W + W - 1])) borderRun++;
  }
  const cut = borderRun / Math.max(b.w, b.h);
  if (cut > 0.15) throw new PipelineError("subject_cropped", "The product is cut off by the edge of the photo; part of it is missing.");
  checks.push({
    id: "subject.frame",
    severity: cut > 0.02 ? "warn" : "pass",
    message: cut > 0.02 ? "The product slightly touches the photo edge." : "The whole product is inside the photo.",
    value: cut,
  });

  // Keep the chosen components plus the soft edge pixels touching them; drop everything else
  // (stray low-alpha specks of background noise included).
  const solid = new Uint8Array(N);
  for (let i = 0; i < N; i++) if (labels[i] >= 0 && keep.has(labels[i])) solid[i] = 1;
  const near = dilate(solid, W, H, Math.max(2, Math.round(Math.hypot(W, H) * 0.002)));
  const out = new Float32Array(N);
  for (let i = 0; i < N; i++) if (near[i]) out[i] = labels[i] >= 0 && !keep.has(labels[i]) ? 0 : alpha.data[i];
  const cleaned = fillSmallHoles({ width: W, height: H, data: out }, chosen.area * 0.005);
  return { alpha: cleaned, box: alphaBox(cleaned) ?? b, area: chosen.area, checks };
}

/** Binary dilation with a square of radius r (separable max filter). */
export function dilate(bin: Uint8Array, W: number, H: number, r: number): Uint8Array {
  const tmp = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    // two sweeps: distance to nearest set pixel on the left and on the right
    let last = -Infinity;
    for (let x = 0; x < W; x++) {
      if (bin[y * W + x]) last = x;
      if (x - last <= r) tmp[y * W + x] = 1;
    }
    last = Infinity;
    for (let x = W - 1; x >= 0; x--) {
      if (bin[y * W + x]) last = x;
      if (last - x <= r) tmp[y * W + x] = 1;
    }
  }
  const out = new Uint8Array(W * H);
  for (let x = 0; x < W; x++) {
    let last = -Infinity;
    for (let y = 0; y < H; y++) {
      if (tmp[y * W + x]) last = y;
      if (y - last <= r) out[y * W + x] = 1;
    }
    last = Infinity;
    for (let y = H - 1; y >= 0; y--) {
      if (tmp[y * W + x]) last = y;
      if (last - y <= r) out[y * W + x] = 1;
    }
  }
  return out;
}

/** Fills enclosed background holes smaller than maxArea (mask noise such as glare on the product). */
export function fillSmallHoles(alpha: Plane, maxArea: number): Plane {
  const inv: Plane = { width: alpha.width, height: alpha.height, data: alpha.data.map((v) => 1 - v) };
  const { labels, comps } = components(inv, 0.5);
  const { width: W, height: H } = alpha;
  const fill = new Set(
    comps
      .filter((c) => c.area <= maxArea && c.box.x > 0 && c.box.y > 0 && c.box.x + c.box.w < W && c.box.y + c.box.h < H)
      .map((c) => c.label),
  );
  if (fill.size === 0) return alpha;
  const data = alpha.data.slice();
  for (let i = 0; i < data.length; i++) if (labels[i] >= 0 && fill.has(labels[i])) data[i] = 1;
  return { width: W, height: H, data };
}

/** Tight box of alpha > threshold, or null when empty. */
export function alphaBox(alpha: Plane, threshold = 0.02): Box | null {
  const { width: W, height: H, data } = alpha;
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++)
      if (data[y * W + x] > threshold) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

function cross(o: number[], a: number[], b: number[]): number {
  return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
}

/**
 * Tilt of the product in degrees, from the minimum-area bounding rectangle of the mask.
 * Normalised to (-45, 45]. Rotating the image by -angle makes that rectangle axis-aligned.
 */
export function tiltAngle(alpha: Plane): number {
  const { width: W, height: H, data } = alpha;
  const pts: number[][] = [];
  for (let y = 0; y < H; y++) {
    let l = -1, r = -1;
    for (let x = 0; x < W; x++) if (data[y * W + x] > 0.5) { if (l < 0) l = x; r = x; }
    if (l >= 0) pts.push([l, y], [r + 1, y], [l, y + 1], [r + 1, y + 1]);
  }
  if (pts.length < 3) return 0;
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const lower: number[][] = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: number[][] = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  const hull = lower.slice(0, -1).concat(upper.slice(0, -1));
  let best = 0;
  let bestArea = Infinity;
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i];
    const b = hull[(i + 1) % hull.length];
    const theta = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const c = Math.cos(theta), s = Math.sin(theta);
    let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
    for (const p of hull) {
      const u = p[0] * c + p[1] * s;
      const v = -p[0] * s + p[1] * c;
      if (u < minU) minU = u;
      if (u > maxU) maxU = u;
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
    }
    const area = (maxU - minU) * (maxV - minV);
    if (area < bestArea - 1e-6) {
      bestArea = area;
      best = theta;
    }
  }
  let deg = (best * 180) / Math.PI;
  while (deg > 45) deg -= 90;
  while (deg <= -45) deg += 90;
  return Math.abs(deg) < 1e-9 ? 0 : deg;
}

/**
 * Gaps in the cut-out: area that a morphological closing (radius 3% of the product's diagonal) adds,
 * relative to the product area. A clean silhouette scores near 0; a mask that lost parts of the product
 * (e.g. white details keyed out together with a white table) leaves deep bays and scores high.
 * Genuine openings (a mug handle) also count, so this is a warning for trusted segmenters.
 */
export function gapRatio(alpha: Plane, box: Box): number {
  const { width: W, height: H } = alpha;
  const bin = new Uint8Array(W * H);
  let area = 0;
  for (let i = 0; i < bin.length; i++)
    if (alpha.data[i] > 0.5) {
      bin[i] = 1;
      area++;
    }
  if (area === 0) return 1;
  const r = Math.max(1, Math.round(Math.hypot(box.w, box.h) * 0.03));
  const grown = dilate(bin, W, H, r);
  for (let i = 0; i < grown.length; i++) grown[i] = 1 - grown[i];
  const closedInv = dilate(grown, W, H, r);
  let added = 0;
  for (let i = 0; i < bin.length; i++) if (!closedInv[i] && !bin[i]) added++;
  return added / area;
}

/** Share of the product's edge band that is semi-transparent; high values mean a fuzzy, unreliable mask. */
export function maskSoftness(alpha: Plane): number {
  let soft = 0, solid = 0;
  for (const v of alpha.data) {
    if (v > 0.9) solid++;
    else if (v > 0.1) soft++;
  }
  return solid === 0 ? 1 : soft / solid;
}
