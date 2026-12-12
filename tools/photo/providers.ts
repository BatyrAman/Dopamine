/**
 * Segmenters: where the product is in the photo. Everything runs on this computer; nothing is uploaded
 * and no API key or paid service is involved.
 *
 * - birefnet   BiRefNet-general (MIT licence), run on the CPU by onnxruntime in a local Python worker.
 * - local-key  heuristic: keys out a plain, evenly coloured backdrop (no model at all).
 *
 * Models only ever return a mask. Product pixels always come from the original photo.
 */
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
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
  /** Frees resources (the model worker) at the end of a batch. */
  close?(): Promise<void>;
}

const HERE = dirname(fileURLToPath(import.meta.url));
export const DEFAULT_MODEL = resolve(HERE, "..", "..", ".photo-cache", "models", "BiRefNet-general-lite.onnx");
const DEFAULT_PYTHON = join(HERE, ".venv", process.platform === "win32" ? "Scripts/python.exe" : "bin/python");

/**
 * BiRefNet in a long-lived local Python process (the 1 GB model loads once per batch).
 * Requests are serialised: one CPU inference at a time keeps memory use predictable.
 */
export function birefnetSegmenter(opts: { python?: string; model?: string } = {}): Segmenter {
  const python = opts.python ?? process.env.PHOTO_PYTHON ?? DEFAULT_PYTHON;
  const model = opts.model ?? process.env.PHOTO_BIREFNET_MODEL ?? DEFAULT_MODEL;
  let proc: ChildProcessWithoutNullStreams | null = null;
  let ready: Promise<void> | null = null;
  let buffered = Buffer.alloc(0);
  let waiter: (() => void) | null = null;
  let queue: Promise<unknown> = Promise.resolve();
  let stderr = "";

  const start = () => {
    if (!existsSync(python)) throw new PipelineError("missing_model", `Python for the local model not found at ${python}. See tools/photo/README.md → Setup.`);
    if (!existsSync(model)) throw new PipelineError("missing_model", `BiRefNet model not found at ${model}. See tools/photo/README.md → Setup.`);
    proc = spawn(python, ["-I", join(HERE, "segment_worker.py"), model], { stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
    proc.stdout.on("data", (d: Buffer) => {
      buffered = Buffer.concat([buffered, d]);
      waiter?.();
    });
    proc.stderr.on("data", (d: Buffer) => (stderr = (stderr + d.toString()).slice(-2000)));
    proc.on("exit", () => {
      proc = null;
      waiter?.();
    });
    ready = (async () => {
      await take(6); // "READY\n"
    })();
  };

  async function take(n: number): Promise<Buffer> {
    while (buffered.length < n) {
      if (!proc) throw new PipelineError("model_crashed", `The local model stopped: ${stderr.trim() || "no details"}`);
      await new Promise<void>((r) => (waiter = r));
      waiter = null;
    }
    const out = buffered.subarray(0, n);
    buffered = buffered.subarray(n);
    return out;
  }

  return {
    id: "birefnet-local",
    segment({ jpeg }) {
      const job = queue.then(async () => {
        if (!proc) start();
        await ready;
        const head = Buffer.alloc(4);
        head.writeUInt32BE(jpeg.length);
        proc!.stdin.write(Buffer.concat([head, jpeg]));
        const len = (await take(4)).readUInt32BE();
        if (len === 0) {
          const msg = await take((await take(4)).readUInt32BE());
          throw new PipelineError("model_error", `Local BiRefNet failed: ${msg.toString("utf8")}`);
        }
        return Buffer.from(await take(len));
      });
      queue = job.catch(() => undefined);
      return job;
    },
    async close() {
      proc?.stdin.end();
      proc = null;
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
    case "birefnet":
      return birefnetSegmenter();
    case "local-key":
    case "local":
      return localKeySegmenter();
    default:
      throw new Error(`Unknown segmenter "${id}". Use birefnet|local-key (both run locally, free).`);
  }
}
