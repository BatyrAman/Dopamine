/**
 * Product photo pipeline:
 *   validate → segment → keep the product → straighten (optional) → tone → edge clean-up
 *   → per ratio: frame → per style: background + shadow (or generated scene) → composite → QC → encode.
 *
 * Identity rule: product pixels come only from the original photo, changed only by global tone
 * correction, rigid rotation/scaling and mild sharpening. Models supply masks and backgrounds;
 * generated scenes get the original product pasted back on top, and QC measures that it matches.
 */
import { createHash } from "node:crypto";
import { applyShadow, canvasSize, decontaminate, MIN_MARGIN, over, placePlane, placeProduct, shadowPlane } from "./compose";
import { alphaBox, gapRatio, maskSoftness, selectSubject, tiltAngle } from "./mask";
import {
  alphaOf,
  backgroundEstimate,
  blurPlane,
  cropRgba,
  decodeImage,
  decodeMask,
  encode,
  fitWithin,
  resizePlane,
  resizeRgba,
  rotateRgba,
  sharpenRgba,
  withAlpha,
} from "./ops";
import type { SceneGenerator, Segmenter } from "./providers";
import {
  checkBackground,
  checkColourAccuracy,
  checkGeometry,
  checkMask,
  checkProductFidelity,
  checkScale,
  checkSceneAlignment,
  validateInput,
  verdict,
} from "./qc";
import { STYLES } from "./styles";
import { applyTone, estimateTone, type Tone } from "./tone";
import { PipelineError, type Box, type Check, type Plane, type Ratio, type Rgba, type Severity, type ShadowMode, type StyleId } from "./types";

export interface MaskCache {
  get(key: string): Promise<Buffer | null>;
  set(key: string, png: Buffer): Promise<void>;
}

export interface PipelineOptions {
  styles: StyleId[];
  ratios: Ratio[];
  segmenter: Segmenter;
  sceneGenerator?: SceneGenerator;
  /** Long side of the exported images. */
  longSide?: number;
  format?: "png" | "webp" | "jpeg";
  /** Share of the limiting canvas side the product occupies. */
  fill?: number;
  shadow?: ShadowMode;
  /** Straighten a slightly tilted product (rigid rotation, up to maxTilt degrees). */
  straighten?: boolean;
  maxTilt?: number;
  /** Box around the wanted product, in source-image pixels. */
  hint?: Box;
  scene?: string;
  cache?: MaskCache;
  /** Resolution the analysis runs at (long side). */
  workSide?: number;
  log?: (msg: string) => void;
  /** Also return the raw and cleaned masks as PNGs (result.debug). */
  debug?: boolean;
}

export interface OutputImage {
  style: StyleId;
  ratio: Ratio;
  width: number;
  height: number;
  format: "png" | "webp" | "jpeg";
  image: Buffer;
  verdict: Severity;
  checks: Check[];
}

export interface PipelineResult {
  source: { width: number; height: number; sha256: string };
  verdict: Severity;
  /** Checks that apply to every output (input, mask, colour). */
  checks: Check[];
  tone?: Tone;
  tilt?: number;
  outputs: OutputImage[];
  timings: Record<string, number>;
  debug: Record<string, Buffer>;
}

async function planePng(p: Plane): Promise<Buffer> {
  const rgba = new Uint8ClampedArray(p.data.length * 4);
  for (let i = 0; i < p.data.length; i++) {
    const v = Math.round(p.data[i] * 255);
    rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = v;
    rgba[i * 4 + 3] = 255;
  }
  return encode({ width: p.width, height: p.height, data: rgba }, "png");
}

function failed(base: Omit<PipelineResult, "verdict" | "outputs">, check: Check): PipelineResult {
  const checks = [...base.checks, check];
  return { ...base, checks, verdict: "fail", outputs: [] };
}

function placeRgba(src: Rgba, width: number, height: number, dx: number, dy: number): Rgba {
  const out = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < src.height; y++) {
    const ty = y + dy;
    if (ty < 0 || ty >= height) continue;
    const x0 = Math.max(0, -dx), x1 = Math.min(src.width, width - dx);
    if (x1 <= x0) continue;
    out.set(src.data.subarray((y * src.width + x0) * 4, (y * src.width + x1) * 4), (ty * width + dx + x0) * 4);
  }
  return { width, height, data: out };
}

async function segmentWithCache(opts: PipelineOptions, sha: string, work: Rgba): Promise<Plane> {
  const key = `${sha}-${opts.segmenter.id}-${work.width}x${work.height}`;
  const cached = await opts.cache?.get(key);
  if (cached) {
    opts.log?.("mask: cache hit");
    return decodeMask(cached, work.width, work.height);
  }
  const segSize = fitWithin(work, 2048);
  const segImg = await resizeRgba(work, segSize.width, segSize.height);
  const result = await opts.segmenter.segment({ jpeg: await encode(segImg, "jpeg", 92), width: segImg.width, height: segImg.height, pixels: segImg });
  const mask = Buffer.isBuffer(result) ? await decodeMask(result, work.width, work.height) : await resizePlane(result, work.width, work.height);
  if (opts.cache) await opts.cache.set(key, await planePng(mask));
  return mask;
}

export async function processImage(input: Buffer, opts: PipelineOptions): Promise<PipelineResult> {
  const t0 = Date.now();
  const timings: Record<string, number> = {};
  const result = await run(input, opts, timings);
  timings.total = Date.now() - t0;
  return result;
}

async function run(input: Buffer, opts: PipelineOptions, timings: Record<string, number>): Promise<PipelineResult> {
  const t0 = Date.now();
  const mark = (k: string, since: number) => (timings[k] = Date.now() - since);
  const sha = createHash("sha256").update(input).digest("hex");
  const longSide = opts.longSide ?? 2048;
  const format = opts.format ?? "webp";
  const shadowMode = opts.shadow ?? "flatlay";

  // 1. Input validation
  const full = await decodeImage(input);
  const debug: Record<string, Buffer> = {};
  const base = { source: { width: full.width, height: full.height, sha256: sha }, checks: [] as Check[], timings, debug };
  const previewSize = fitWithin(full, 1024);
  const preview = await resizeRgba(full, previewSize.width, previewSize.height);
  base.checks.push(...validateInput(full, preview));
  if (verdict(base.checks) === "fail") return { ...base, verdict: "fail", outputs: [] };
  const workSize = fitWithin(full, opts.workSide ?? 2600);
  const work = await resizeRgba(full, workSize.width, workSize.height);
  mark("decode", t0);

  // 2–4. Segmentation, product selection, mask quality
  let t = Date.now();
  let alpha: Plane;
  try {
    const raw = await segmentWithCache(opts, sha, work);
    if (opts.debug) debug.mask = await planePng(raw);
    const k = work.width / full.width;
    const hint = opts.hint && { x: opts.hint.x * k, y: opts.hint.y * k, w: opts.hint.w * k, h: opts.hint.h * k };
    const subject = selectSubject(raw, { hint });
    base.checks.push(...subject.checks);
    alpha = subject.alpha;
    if (opts.debug) debug.subject = await planePng(alpha);
  } catch (e) {
    // A missing key or a locked/empty account is a setup problem, not a problem with this photo: stop the batch.
    if (e instanceof PipelineError && e.code !== "missing_key" && e.code !== "provider_auth") return failed(base, { id: `segment.${e.code}`, severity: "fail", message: e.message });
    throw e;
  }
  base.checks.push(...checkMask(maskSoftness(alpha), gapRatio(alpha, alphaBox(alpha) ?? { x: 0, y: 0, w: alpha.width, h: alpha.height }), opts.segmenter.lowTrust));
  mark("segment", t);

  // 5. Lighting and colour correction (global, bounded)
  t = Date.now();
  const tone = estimateTone(preview);
  const toned = applyTone(work, tone);
  base.checks.push(...checkColourAccuracy(work, toned, alpha));
  const bgEst = await backgroundEstimate(toned, alpha, Math.max(work.width, work.height) * 0.01);
  let layer = decontaminate(toned, alpha, bgEst);
  mark("tone", t);

  // Geometry: optional rigid straightening of a slightly tilted product
  let tilt = 0;
  if (opts.straighten) {
    const angle = tiltAngle(alpha);
    const maxTilt = opts.maxTilt ?? 10;
    if (Math.abs(angle) >= 0.7 && Math.abs(angle) <= maxTilt) {
      layer = await rotateRgba(layer, -angle);
      tilt = angle;
      base.checks.push({ id: "geometry.straighten", severity: "pass", message: `Straightened by ${angle.toFixed(1)}°.`, value: angle });
    } else if (Math.abs(angle) > maxTilt) {
      base.checks.push({ id: "geometry.straighten", severity: "pass", message: `Kept the product's ${angle.toFixed(1)}° placement (looks intentional).`, value: angle });
    }
  }
  const layerAlpha = alphaOf(layer);
  const box = alphaBox(layerAlpha);
  if (!box) return failed(base, { id: "segment.empty", severity: "fail", message: "The product mask is empty." });
  const product = cropRgba(layer, box.x, box.y, box.w, box.h);
  // Resolution of the product in the ORIGINAL photo, to know whether exports enlarge it.
  const sourceScale = full.width / work.width;

  // 6–9. Framing, backgrounds, shadows, compositing, QC
  const outputs: OutputImage[] = [];
  for (const ratio of opts.ratios) {
    t = Date.now();
    const canvas = canvasSize(ratio, longSide);
    const place = placeProduct({ w: box.w, h: box.h }, canvas, { fill: opts.fill, mode: shadowMode });
    const scaled = await resizeRgba(product, place.w, place.h);
    const sharpened = withAlpha(await sharpenRgba(scaled), alphaOf(scaled));
    const fg = placeRgba(sharpened, canvas.width, canvas.height, place.x, place.y);
    const ref = placeRgba(scaled, canvas.width, canvas.height, place.x, place.y);
    const alphaCanvas = placePlane(alphaOf(scaled), canvas.width, canvas.height, place.x, place.y);
    const ratioChecks = [
      ...checkGeometry({ x: 0, y: 0, w: box.w, h: box.h }, place, canvas, MIN_MARGIN),
      ...checkScale(place.scale / sourceScale),
    ];

    for (const styleId of opts.styles) {
      const style = STYLES[styleId];
      const checks: Check[] = [...ratioChecks];
      let out: Rgba;
      try {
        if (style.background) {
          const bg = style.background(canvas.width, canvas.height);
          const shadow = await shadowPlane(alphaCanvas, place, shadowMode, blurPlane, style);
          const backdrop = applyShadow(bg, shadow, style.shadow.color);
          out = over(backdrop, fg);
          checks.push(...checkProductFidelity(out, over(backdrop, ref), alphaCanvas));
          checks.push(...checkBackground(out, backdrop, alphaCanvas));
        } else {
          if (!opts.sceneGenerator) throw new PipelineError("no_scene_generator", "Lifestyle style needs a scene generator (--scene-provider).");
          opts.log?.(`scene: ${opts.sceneGenerator.id} ${ratio}`);
          const generated = await opts.sceneGenerator.generate({
            png: await encode(ref, "png"),
            width: canvas.width,
            height: canvas.height,
            prompt: opts.scene ?? style.scene ?? "",
          });
          const sceneRaw = await decodeImage(generated);
          const scene = await resizeRgba(sceneRaw, canvas.width, canvas.height);
          for (let i = 3; i < scene.data.length; i += 4) scene.data[i] = 255;
          checks.push(...checkSceneAlignment(scene, ref, alphaCanvas));
          out = over(scene, fg); // the original product always wins over whatever the generator drew
          checks.push(...checkProductFidelity(out, over(scene, ref), alphaCanvas));
        }
      } catch (e) {
        if (!(e instanceof PipelineError)) throw e;
        outputs.push({ style: styleId, ratio, width: canvas.width, height: canvas.height, format, image: Buffer.alloc(0), verdict: "fail", checks: [...checks, { id: `style.${e.code}`, severity: "fail", message: e.message }] });
        continue;
      }
      const all = [...base.checks, ...checks];
      outputs.push({ style: styleId, ratio, width: canvas.width, height: canvas.height, format, image: await encode(out, format), verdict: verdict(all), checks });
    }
    mark(`compose ${ratio}`, t);
  }
  const overall = outputs.length === 0 ? "fail" : verdict([...base.checks, ...outputs.map((o) => ({ id: "o", severity: o.verdict, message: "" }))]);
  return { ...base, verdict: overall, tone, tilt, outputs };
}
