/** Image I/O and resampling (sharp + HEIC decoder), plus a float Gaussian blur for masks and shadows. */
import decodeHeic from "heic-decode";
import sharp, { type Sharp } from "sharp";
import { PipelineError, type Plane, type Rgba } from "./types";

sharp.cache(false);

const MAX_INPUT_BYTES = 80 * 1024 * 1024;
const MAX_PIXELS = 60_000_000;

export function isHeic(buf: Buffer): boolean {
  if (buf.length < 12 || buf.toString("ascii", 4, 8) !== "ftyp") return false;
  return ["heic", "heix", "hevc", "hevx", "heim", "heis", "mif1", "msf1"].includes(buf.toString("ascii", 8, 12));
}

/** Decodes JPEG/PNG/WebP/TIFF/AVIF (EXIF orientation applied) or HEIC into RGBA pixels. */
export async function decodeImage(buf: Buffer): Promise<Rgba> {
  if (buf.length === 0) throw new PipelineError("empty_file", "The file is empty.");
  if (buf.length > MAX_INPUT_BYTES) throw new PipelineError("file_too_large", "The file is larger than 80 MB.");
  try {
    if (isHeic(buf)) {
      const img = await decodeHeic({ buffer: buf });
      if (img.width * img.height > MAX_PIXELS) throw new PipelineError("too_many_pixels", "The image has more than 60 megapixels.");
      return { width: img.width, height: img.height, data: new Uint8ClampedArray(img.data.buffer, img.data.byteOffset, img.data.byteLength) };
    }
    const { data, info } = await sharp(buf, { limitInputPixels: MAX_PIXELS }).rotate().ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    return { width: info.width, height: info.height, data: new Uint8ClampedArray(data.buffer, data.byteOffset, data.byteLength) };
  } catch (e) {
    if (e instanceof PipelineError) throw e;
    throw new PipelineError("unreadable_image", `The file is not a readable image (${(e as Error).message}).`);
  }
}

function raw(img: Rgba) {
  return sharp(Buffer.from(img.data.buffer, img.data.byteOffset, img.data.byteLength), { raw: { width: img.width, height: img.height, channels: 4 } });
}

async function toRgba(s: Sharp): Promise<Rgba> {
  const { data, info } = await s.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data: new Uint8ClampedArray(data.buffer, data.byteOffset, data.byteLength) };
}

/** Resize with a Lanczos kernel; sharp premultiplies alpha internally so edges do not darken. */
export function resizeRgba(img: Rgba, width: number, height: number): Promise<Rgba> {
  if (img.width === width && img.height === height) return Promise.resolve(img);
  return toRgba(raw(img).resize(width, height, { fit: "fill", kernel: "lanczos3" }));
}

export function fitWithin(img: { width: number; height: number }, longSide: number): { width: number; height: number } {
  const s = Math.min(1, longSide / Math.max(img.width, img.height));
  return { width: Math.max(1, Math.round(img.width * s)), height: Math.max(1, Math.round(img.height * s)) };
}

export function cropRgba(img: Rgba, x: number, y: number, w: number, h: number): Rgba {
  const out = new Uint8ClampedArray(w * h * 4);
  for (let r = 0; r < h; r++) out.set(img.data.subarray(((y + r) * img.width + x) * 4, ((y + r) * img.width + x + w) * 4), r * w * 4);
  return { width: w, height: h, data: out };
}

export function cropPlane(p: Plane, x: number, y: number, w: number, h: number): Plane {
  const out = new Float32Array(w * h);
  for (let r = 0; r < h; r++) out.set(p.data.subarray((y + r) * p.width + x, (y + r) * p.width + x + w), r * w);
  return { width: w, height: h, data: out };
}

/** Rotates by `deg` (clockwise), expanding the canvas; new areas are transparent. */
export function rotateRgba(img: Rgba, deg: number): Promise<Rgba> {
  return toRgba(raw(img).rotate(deg, { background: { r: 0, g: 0, b: 0, alpha: 0 } }));
}

/** Mild, detail-preserving sharpening of the L channel (compensates resampling softness only). */
export function sharpenRgba(img: Rgba, sigma = 0.6): Promise<Rgba> {
  return toRgba(raw(img).sharpen({ sigma, m1: 0.4, m2: 1.2 }));
}

export async function encode(img: Rgba, format: "png" | "webp" | "jpeg", quality = 92): Promise<Buffer> {
  const s = raw(img);
  if (format === "png") return s.png({ compressionLevel: 9 }).toBuffer();
  if (format === "webp") return s.webp({ quality, alphaQuality: 100, smartSubsample: true }).toBuffer();
  return s.flatten({ background: "#ffffff" }).jpeg({ quality, chromaSubsampling: "4:4:4", mozjpeg: true }).toBuffer();
}

/** Alpha channel of an RGBA image as a plane. */
export function alphaOf(img: Rgba): Plane {
  const out = new Float32Array(img.width * img.height);
  for (let i = 0; i < out.length; i++) out[i] = img.data[i * 4 + 3] / 255;
  return { width: img.width, height: img.height, data: out };
}

export function withAlpha(img: Rgba, alpha: Plane): Rgba {
  const out = new Uint8ClampedArray(img.data);
  for (let i = 0; i < alpha.data.length; i++) out[i * 4 + 3] = Math.round(alpha.data[i] * 255);
  return { width: img.width, height: img.height, data: out };
}

/** Reads a mask returned by a model: its alpha if it has a real one, otherwise its grey level. Resized to W×H. */
export async function decodeMask(buf: Buffer, width: number, height: number): Promise<Plane> {
  const img = await toRgba(sharp(buf).resize(width, height, { fit: "fill", kernel: "lanczos3" }));
  let alphaVaries = false;
  for (let i = 3; i < img.data.length; i += 4 * 97) if (img.data[i] < 250) { alphaVaries = true; break; }
  const out = new Float32Array(width * height);
  for (let i = 0; i < out.length; i++) out[i] = (alphaVaries ? img.data[i * 4 + 3] : img.data[i * 4]) / 255;
  return { width, height, data: out };
}

export function resizePlane(p: Plane, width: number, height: number): Promise<Plane> {
  if (p.width === width && p.height === height) return Promise.resolve(p);
  const rgba = new Uint8ClampedArray(p.width * p.height * 4);
  for (let i = 0; i < p.data.length; i++) {
    const v = Math.round(p.data[i] * 255);
    rgba[i * 4] = v;
    rgba[i * 4 + 3] = 255;
  }
  return resizeRgba({ width: p.width, height: p.height, data: rgba }, width, height).then((r) => {
    const out = new Float32Array(width * height);
    for (let i = 0; i < out.length; i++) out[i] = r.data[i * 4] / 255;
    return { width, height, data: out };
  });
}

function boxBlurH(src: Float32Array, dst: Float32Array, W: number, H: number, r: number) {
  const inv = 1 / (2 * r + 1);
  for (let y = 0; y < H; y++) {
    const row = y * W;
    let acc = 0;
    for (let x = -r; x <= r; x++) acc += src[row + Math.min(W - 1, Math.max(0, x))];
    for (let x = 0; x < W; x++) {
      dst[row + x] = acc * inv;
      acc += src[row + Math.min(W - 1, x + r + 1)] - src[row + Math.max(0, x - r)];
    }
  }
}

function boxBlurV(src: Float32Array, dst: Float32Array, W: number, H: number, r: number) {
  const inv = 1 / (2 * r + 1);
  for (let x = 0; x < W; x++) {
    let acc = 0;
    for (let y = -r; y <= r; y++) acc += src[Math.min(H - 1, Math.max(0, y)) * W + x];
    for (let y = 0; y < H; y++) {
      dst[y * W + x] = acc * inv;
      acc += src[Math.min(H - 1, y + r + 1) * W + x] - src[Math.max(0, y - r) * W + x];
    }
  }
}

/** Gaussian blur approximated by three box blurs (float precision: no banding in soft shadows). */
export async function blurPlane(p: Plane, sigma: number): Promise<Plane> {
  if (sigma < 0.5) return p;
  // Three passes of width 2r+1 have variance 3·((2r+1)²−1)/12 = σ².
  const r = Math.max(1, Math.round((Math.sqrt(4 * sigma * sigma + 1) - 1) / 2));
  const a = p.data.slice();
  const b = new Float32Array(a.length);
  for (let k = 0; k < 3; k++) {
    boxBlurH(a, b, p.width, p.height, r);
    boxBlurV(b, a, p.width, p.height, r);
  }
  return { width: p.width, height: p.height, data: a };
}

/**
 * Local colour of the old background around the product (normalised convolution of the
 * background-only pixels). Used to decontaminate semi-transparent edges.
 */
export async function backgroundEstimate(img: Rgba, alpha: Plane, sigma: number): Promise<Rgba> {
  const N = alpha.data.length;
  const weight = new Float32Array(N);
  for (let i = 0; i < N; i++) weight[i] = alpha.data[i] < 0.05 ? 1 : 0;
  const w = await blurPlane({ ...alpha, data: weight }, sigma);
  const out = new Uint8ClampedArray(img.data.length);
  for (let c = 0; c < 3; c++) {
    const ch = new Float32Array(N);
    for (let i = 0; i < N; i++) ch[i] = img.data[i * 4 + c] * weight[i];
    const bl = await blurPlane({ ...alpha, data: ch }, sigma);
    for (let i = 0; i < N; i++) out[i * 4 + c] = w.data[i] > 1e-4 ? bl.data[i] / w.data[i] : img.data[i * 4 + c];
  }
  for (let i = 0; i < N; i++) out[i * 4 + 3] = 255;
  return { width: img.width, height: img.height, data: out };
}
