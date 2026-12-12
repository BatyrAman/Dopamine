import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { productPhoto } from "./fixtures";
import { encode } from "./ops";
import { processImage, type PipelineOptions } from "./pipeline";
import { birefnetSegmenter, localKeySegmenter, type Segmenter } from "./providers";
import { PipelineError, type Plane, type Rgba } from "./types";

const exactMask = (mask: Plane): Segmenter => ({ id: "test-exact", segment: async () => mask });

async function decode(buf: Buffer): Promise<Rgba> {
  const { data, info } = await sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data: new Uint8ClampedArray(data) };
}

function pixel(img: Rgba, x: number, y: number) {
  const o = (y * img.width + x) * 4;
  return [img.data[o], img.data[o + 1], img.data[o + 2]];
}

/** Box of the product's red knit (ignores the soft shadow around it). */
function productBox(img: Rgba) {
  let x0 = img.width, y0 = img.height, x1 = -1, y1 = -1;
  for (let y = 0; y < img.height; y++)
    for (let x = 0; x < img.width; x++) {
      const [r, g] = pixel(img, x, y);
      if (r > g + 90) {
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      }
    }
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

const fixture = productPhoto({ dim: 0.7 });
let photo: Buffer;
const base = (): Omit<PipelineOptions, "segmenter"> => ({ styles: ["white"], ratios: ["1:1"], longSide: 800, format: "png" });

describe("processImage", { timeout: 60_000 }, () => {
  it("turns a dim photo on a textured table into a white-studio shot, keeping the product", async () => {
    photo ??= await encode(fixture.img, "png");
    const r = await processImage(photo, { ...base(), ratios: ["1:1", "4:5", "16:9"], segmenter: exactMask(fixture.mask) });
    expect(r.verdict).not.toBe("fail");
    expect(r.outputs).toHaveLength(3);
    for (const o of r.outputs) {
      expect(o.verdict).not.toBe("fail");
      const img = await decode(o.image);
      expect([img.width, img.height]).toEqual([o.width, o.height]);
      // Pure white studio background in the corners, no table texture left.
      expect(pixel(img, 5, 5)).toEqual([255, 255, 255]);
      expect(pixel(img, img.width - 5, img.height - 5)).toEqual([255, 255, 255]);
      // Same proportions as the original product (360×560), centred with negative space.
      const b = productBox(img);
      expect(Math.abs(b.w / b.h / (360 / 560) - 1)).toBeLessThan(0.02);
      expect(Math.min(b.x, img.width - b.x - b.w)).toBeGreaterThan(img.width * 0.05);
    }
    // Pattern preserved: the green cross is still green, the body still red, the "label" stripe still white.
    const sq = await decode(r.outputs[0].image);
    const b = productBox(sq);
    const s = b.w / 360;
    const at = (px: number, py: number) => pixel(sq, Math.round(b.x + px * s), Math.round(b.y + py * s));
    const [cr, cg] = at(30, 30);
    expect(cg).toBeGreaterThan(cr);
    const [rr, rg] = at(5, 5);
    expect(rr).toBeGreaterThan(rg * 3);
    expect(Math.min(...at(180, 490))).toBeGreaterThan(200);
    // The correction brightened the dim photo.
    expect(r.tone!.white).toBeLessThan(1);
  });

  it("renders every studio style with the expected backdrop", async () => {
    photo ??= await encode(fixture.img, "png");
    const r = await processImage(photo, { ...base(), styles: ["white", "minimal", "luxury"], segmenter: exactMask(fixture.mask) });
    const [white, minimal, luxury] = await Promise.all(r.outputs.map((o) => decode(o.image)));
    expect(pixel(white, 2, 2)).toEqual([255, 255, 255]);
    const [mr, , mb] = pixel(minimal, 400, 30);
    expect(mr).toBeGreaterThan(mb); // warm off-white
    expect(Math.max(...pixel(luxury, 400, 30))).toBeLessThan(80); // charcoal
    expect(r.outputs.every((o) => o.verdict !== "fail")).toBe(true);
  });

  it("renders the cream, pastel pink and lavender presets drawn in code", async () => {
    photo ??= await encode(fixture.img, "png");
    const r = await processImage(photo, { ...base(), styles: ["cream", "pink", "lavender"], segmenter: exactMask(fixture.mask) });
    const [cream, pink, lavender] = await Promise.all(r.outputs.map((o) => decode(o.image)));
    const [cr, , cb] = pixel(cream, 400, 30);
    expect(cr).toBeGreaterThan(cb); // warm
    const [pr, pg] = pixel(pink, 400, 30);
    expect(pr).toBeGreaterThan(pg); // pink
    const [lr, lg, lb] = pixel(lavender, 400, 30);
    expect(lb).toBeGreaterThan(lg); // violet tint
    expect(lb).toBeGreaterThanOrEqual(lr);
    expect(r.outputs.every((o) => o.verdict !== "fail")).toBe(true);
  });

  it("rejects, with a reason, a photo containing two similar products", async () => {
    const two = productPhoto({ box: { x: 60, y: 300, w: 300, h: 500 }, extra: { x: 640, y: 300, w: 300, h: 500 } });
    const mask: Plane = { ...two.mask, data: two.mask.data.slice() };
    const r = await processImage(await encode(two.img, "png"), { ...base(), segmenter: exactMask(mask) });
    expect(r.verdict).toBe("fail");
    expect(r.outputs).toHaveLength(0);
    expect(r.checks.some((c) => c.id === "segment.ambiguous_subject")).toBe(true);
  });

  it("rejects a tiny or unreadable input", async () => {
    const tiny = await encode(productPhoto({ width: 300, height: 300, box: { x: 100, y: 100, w: 100, h: 100 } }).img, "png");
    const r = await processImage(tiny, { ...base(), segmenter: localKeySegmenter() });
    expect(r.verdict).toBe("fail");
    expect(r.checks.find((c) => c.id === "input.resolution")!.severity).toBe("fail");
    await expect(processImage(Buffer.from("not an image"), { ...base(), segmenter: localKeySegmenter() })).rejects.toThrow(PipelineError);
  });

  it("uses the mask cache instead of calling the segmenter twice", async () => {
    photo ??= await encode(fixture.img, "png");
    const store = new Map<string, Buffer>();
    let calls = 0;
    const seg: Segmenter = { id: "counting", segment: async () => (calls++, fixture.mask) };
    const cache = { get: async (k: string) => store.get(k) ?? null, set: async (k: string, v: Buffer) => void store.set(k, v) };
    await processImage(photo, { ...base(), segmenter: seg, cache });
    await processImage(photo, { ...base(), segmenter: seg, cache });
    expect(calls).toBe(1);
  });

  it("stops the batch with a setup error when the local model is missing (no paid fallback)", async () => {
    photo ??= await encode(fixture.img, "png");
    const seg = birefnetSegmenter({ python: process.execPath, model: "does-not-exist.onnx" });
    await expect(processImage(photo, { ...base(), segmenter: seg })).rejects.toMatchObject({ code: "missing_model" });
  });
});
