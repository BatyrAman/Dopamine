/**
 * External AI services, behind two small interfaces so they can be swapped or mocked.
 *
 * - fal.ai BiRefNet v2       (segmentation)  POST https://fal.run/fal-ai/birefnet/v2
 * - fal.ai Bria Product Shot (lifestyle bg)  POST https://fal.run/fal-ai/bria/product-shot
 * - Photoroom Image Editing  (both)          POST https://image-api.photoroom.com/v2/edit
 * - local "key" segmenter    (no API; plain, evenly coloured backdrops only)
 *
 * Models only ever return a mask or a background. Product pixels always come from the original photo.
 */
import { rgbToLab } from "./color";
import { PipelineError, type Plane, type Rgba } from "./types";

export interface SegmentInput {
  /** JPEG of the photo at the working resolution. */
  jpeg: Buffer;
  width: number;
  height: number;
  /** Raw pixels of the same image, for local segmenters. */
  pixels: Rgba;
}

/** Returns an encoded image (PNG) whose alpha channel, or grey level when opaque, is the product mask. */
export interface Segmenter {
  id: string;
  /** Results need stricter mask checks (heuristic, not a trained model). */
  lowTrust?: boolean;
  segment(input: SegmentInput): Promise<Buffer | Plane>;
}

export interface SceneInput {
  /** PNG of the final canvas with only the product on a transparent background. */
  png: Buffer;
  width: number;
  height: number;
  prompt: string;
}

/** Returns an encoded image of the whole scene, with the product left where it was. */
export interface SceneGenerator {
  id: string;
  generate(input: SceneInput): Promise<Buffer>;
}

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

const RETRIES = 2;
const TIMEOUT_MS = 120_000;

async function request(fetchImpl: FetchLike, url: string, init: RequestInit, service: string): Promise<Response> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= RETRIES; attempt++) {
    try {
      const res = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (res.ok) return res;
      const body = (await res.text()).slice(0, 300);
      // 4xx (bad key, bad input, no credits) will not get better by retrying; 429/5xx might.
      // 401/402/403: bad key, plan quota used up, locked account or no balance — a setup problem that stops the whole batch.
      if (res.status === 401 || res.status === 402 || res.status === 403) throw new PipelineError("provider_auth", `${service} returned ${res.status}: ${body}`);
      if (res.status !== 429 && res.status < 500) throw new PipelineError("provider_rejected", `${service} returned ${res.status}: ${body}`);
      lastError = new PipelineError("provider_unavailable", `${service} returned ${res.status}: ${body}`);
    } catch (e) {
      if (e instanceof PipelineError && (e.code === "provider_rejected" || e.code === "provider_auth")) throw e;
      lastError = e;
    }
    await new Promise((r) => setTimeout(r, 1500 * 2 ** attempt));
  }
  throw lastError instanceof PipelineError ? lastError : new PipelineError("provider_unavailable", `${service} is unreachable: ${String(lastError)}`);
}

async function download(fetchImpl: FetchLike, url: string, service: string): Promise<Buffer> {
  if (url.startsWith("data:")) return Buffer.from(url.slice(url.indexOf(",") + 1), "base64");
  const res = await request(fetchImpl, url, {}, service);
  return Buffer.from(await res.arrayBuffer());
}

function requireKey(name: string): string {
  const v = process.env[name];
  if (!v) throw new PipelineError("missing_key", `Set ${name} in the environment (see tools/photo/README.md).`);
  return v;
}

export function falSegmenter(fetchImpl: FetchLike = fetch, key = () => requireKey("FAL_KEY")): Segmenter {
  return {
    id: "fal-birefnet-v2",
    async segment({ jpeg }) {
      const res = await request(
        fetchImpl,
        "https://fal.run/fal-ai/birefnet/v2",
        {
          method: "POST",
          headers: { Authorization: `Key ${key()}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            image_url: `data:image/jpeg;base64,${jpeg.toString("base64")}`,
            model: "General Use (Heavy)",
            operating_resolution: "2048x2048",
            mask_only: true,
            output_format: "png",
            sync_mode: true,
          }),
        },
        "fal BiRefNet",
      );
      const json = (await res.json()) as { image?: { url?: string } };
      if (!json.image?.url) throw new PipelineError("provider_bad_output", "fal BiRefNet returned no mask.");
      return download(fetchImpl, json.image.url, "fal BiRefNet");
    },
  };
}

export function falSceneGenerator(fetchImpl: FetchLike = fetch, key = () => requireKey("FAL_KEY")): SceneGenerator {
  return {
    id: "fal-bria-product-shot",
    async generate({ png, prompt }) {
      const res = await request(
        fetchImpl,
        "https://fal.run/fal-ai/bria/product-shot",
        {
          method: "POST",
          headers: { Authorization: `Key ${key()}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            image_url: `data:image/png;base64,${png.toString("base64")}`,
            scene_description: prompt,
            placement_type: "original",
            original_quality: true,
            optimize_description: true,
            fast: false,
            num_results: 1,
            sync_mode: true,
          }),
        },
        "fal Bria Product Shot",
      );
      const json = (await res.json()) as { images?: { url?: string }[] };
      const url = json.images?.[0]?.url;
      if (!url) throw new PipelineError("provider_bad_output", "fal Bria Product Shot returned no image.");
      return download(fetchImpl, url, "fal Bria Product Shot");
    },
  };
}

function photoroomForm(file: Buffer, type: string, fields: Record<string, string>): FormData {
  const form = new FormData();
  form.append("imageFile", new Blob([new Uint8Array(file)], { type }), type === "image/png" ? "image.png" : "image.jpg");
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  return form;
}

export function photoroomSegmenter(fetchImpl: FetchLike = fetch, key = () => requireKey("PHOTOROOM_API_KEY")): Segmenter {
  return {
    id: "photoroom",
    async segment({ jpeg }) {
      const res = await request(
        fetchImpl,
        "https://image-api.photoroom.com/v2/edit",
        {
          method: "POST",
          headers: { "x-api-key": key() },
          body: photoroomForm(jpeg, "image/jpeg", { removeBackground: "true", referenceBox: "originalImage", outputSize: "originalImage" }),
        },
        "Photoroom",
      );
      return Buffer.from(await res.arrayBuffer());
    },
  };
}

export function photoroomSceneGenerator(fetchImpl: FetchLike = fetch, key = () => requireKey("PHOTOROOM_API_KEY")): SceneGenerator {
  return {
    id: "photoroom-ai-background",
    async generate({ png, prompt }) {
      const res = await request(
        fetchImpl,
        "https://image-api.photoroom.com/v2/edit",
        {
          method: "POST",
          headers: { "x-api-key": key() },
          body: photoroomForm(png, "image/png", { referenceBox: "originalImage", outputSize: "originalImage", "background.prompt": prompt }),
        },
        "Photoroom",
      );
      return Buffer.from(await res.arrayBuffer());
    },
  };
}

/**
 * Free, offline segmenter for products shot on a plain, evenly coloured backdrop (paper, sweep, plain table).
 * Estimates the backdrop colour from the photo's border and keys it out. Unreliable on textured surfaces;
 * the mask and quality checks will reject poor results rather than ship them.
 */
export function localKeySegmenter(threshold = 28): Segmenter {
  return {
    id: "local-key",
    lowTrust: true,
    async segment({ pixels }) {
      const { width: W, height: H, data } = pixels;
      const border: number[][] = [];
      const band = Math.max(2, Math.round(Math.min(W, H) * 0.02));
      for (let y = 0; y < H; y += 2)
        for (let x = 0; x < W; x += 2)
          if (x < band || y < band || x >= W - band || y >= H - band) {
            const o = (y * W + x) * 4;
            border.push([data[o], data[o + 1], data[o + 2]]);
          }
      const median = [0, 1, 2].map((c) => {
        const v = border.map((p) => p[c]).sort((a, b) => a - b);
        return v[v.length >> 1];
      });
      // Lab distance with lightness down-weighted: the backdrop in shadow (same colour, darker)
      // still counts as backdrop, so the original cast shadow is not cut out with the product.
      const bg = rgbToLab(median[0], median[1], median[2]);
      const out = new Float32Array(W * H);
      const soft = threshold * 0.5;
      for (let i = 0; i < W * H; i++) {
        const o = i * 4;
        const lab = rgbToLab(data[o], data[o + 1], data[o + 2]);
        const dL = lab[0] - bg[0];
        const d = Math.hypot(dL > 0 ? dL : dL * 0.35, lab[1] - bg[1], lab[2] - bg[2]);
        out[i] = Math.min(1, Math.max(0, (d - (threshold - soft)) / (2 * soft)));
      }
      return { width: W, height: H, data: out };
    },
  };
}

export function makeSegmenter(id: string): Segmenter {
  switch (id) {
    case "fal":
      return falSegmenter();
    case "photoroom":
      return photoroomSegmenter();
    case "local":
      return localKeySegmenter();
    default:
      throw new Error(`Unknown segmenter "${id}". Use fal|photoroom|local.`);
  }
}

export function makeSceneGenerator(id: string): SceneGenerator {
  switch (id) {
    case "fal":
      return falSceneGenerator();
    case "photoroom":
      return photoroomSceneGenerator();
    default:
      throw new Error(`Unknown scene generator "${id}". Use fal|photoroom.`);
  }
}
