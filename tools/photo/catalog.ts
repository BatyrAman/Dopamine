/**
 * Builds the website's product images from the real product photos, fully locally (no API keys, no paid services).
 *
 *   npm run photo:catalog -- "<folder with one sub-folder per product>" [--only toy,uno]
 *
 * Reads tools/photo/catalog.json (which photo is which product), runs each photo through the pipeline
 * with the local BiRefNet segmenter, and writes:
 *   public/images/products/<id>/main.webp, thumb.webp, variant-<n>.webp, main-<preset>.webp
 *   public/images/products/manifest.json          full record: sources, QC verdicts, 3D status
 *   src/components/builder/productImages.ts       what the site imports (generated, do not edit)
 */
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { processImage, SETUP_ERRORS, type MaskCache, type PipelineResult } from "./pipeline";
import { birefnetSegmenter } from "./providers";
import { CREAM, LAVENDER, PINK } from "./styles";
import { PipelineError, type ShadowMode, type StyleId } from "./types";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..", "..");
const OUT = join(ROOT, "public", "images", "products");
const MANIFEST = join(OUT, "manifest.json");
const SITE_MODULE = join(ROOT, "src", "components", "builder", "productImages.ts");
const SIZE = 1200;
const THUMB = 480;
const QUALITY = 82;
const PRESET_BG: Partial<Record<StyleId, string>> = { white: "#FFFFFF", cream: CREAM, pink: PINK, lavender: LAVENDER };

type Slot = string[];
interface ProductSpec {
  id: string;
  folder: string;
  shadow: ShadowMode;
  main: Slot;
  variants: Slot[];
}
interface Catalog {
  sitePreset: StyleId;
  presets: StyleId[];
  products: ProductSpec[];
}

interface ImageRecord {
  file: string;
  source: string;
  verdict: "pass" | "warn";
  warnings: string[];
}
export interface ManifestEntry {
  id: string;
  sourceFolder: string;
  main: ImageRecord | null;
  thumb: string | null;
  presets: Partial<Record<StyleId, string>>;
  variants: ImageRecord[];
  rejected: { source: string; reasons: string[] }[];
  model: { status: "unavailable"; reason: string } | { status: "verified"; file: string };
}

const MODEL_REASON =
  "Not enough source views for an accurate 3D model: the photos are 1-2 front shots per design. Photogrammetry needs 30+ overlapping views all the way round (see tools/photo/README.md → 3D models).";

function fileCache(dir: string): MaskCache {
  return {
    async get(key) {
      const p = join(dir, `${key}.png`);
      return existsSync(p) ? readFile(p) : null;
    },
    async set(key, png) {
      await mkdir(dir, { recursive: true });
      await writeFile(join(dir, `${key}.png`), png);
    },
  };
}

const problems = (r: PipelineResult, severity: "warn" | "fail") =>
  [...new Set([...r.checks, ...r.outputs.flatMap((o) => o.checks)].filter((c) => c.severity === severity).map((c) => c.message))];

const webp = (png: Buffer, size: number) => sharp(png).resize(size, size, { fit: "inside", kernel: "lanczos3" }).webp({ quality: QUALITY, effort: 6 }).toBuffer();

async function main() {
  const args = process.argv.slice(2);
  const source = args.find((a) => !a.startsWith("--"));
  const onlyIdx = args.indexOf("--only");
  const only = onlyIdx >= 0 ? new Set(args[onlyIdx + 1].split(",")) : null;
  if (!source) throw new Error('Usage: npm run photo:catalog -- "<photos folder>" [--only id,id]');

  const catalog = JSON.parse(await readFile(join(HERE, "catalog.json"), "utf8")) as Catalog;
  const manifest: Record<string, ManifestEntry> = existsSync(MANIFEST) ? JSON.parse(await readFile(MANIFEST, "utf8")).products : {};
  const segmenter = birefnetSegmenter();
  const cache = fileCache(join(ROOT, ".photo-cache", "masks"));
  const styles = [...new Set([catalog.sitePreset, ...catalog.presets])];

  const run = async (spec: ProductSpec, slot: Slot, entry: ManifestEntry) => {
    for (const name of slot) {
      const path = join(source, spec.folder, name);
      if (!existsSync(path)) {
        entry.rejected.push({ source: `${spec.folder}/${name}`, reasons: ["file not found"] });
        continue;
      }
      try {
        const r = await processImage(await readFile(path), { styles, ratios: ["1:1"], longSide: SIZE, format: "png", shadow: spec.shadow, segmenter, cache });
        if (r.verdict === "fail") {
          entry.rejected.push({ source: `${spec.folder}/${name}`, reasons: problems(r, "fail") });
          console.log(`  reject ${name}: ${problems(r, "fail").join("; ")}`);
          continue;
        }
        return { r, source: `${spec.folder}/${name}` };
      } catch (e) {
        if (e instanceof PipelineError && SETUP_ERRORS.has(e.code)) throw e;
        entry.rejected.push({ source: `${spec.folder}/${name}`, reasons: [(e as Error).message] });
      }
    }
    return null;
  };

  try {
    for (const spec of catalog.products) {
      if (only && !only.has(spec.id)) continue;
      console.log(`${spec.id} (${spec.folder})`);
      const dir = join(OUT, spec.id);
      await mkdir(dir, { recursive: true });
      const entry: ManifestEntry = { id: spec.id, sourceFolder: spec.folder, main: null, thumb: null, presets: {}, variants: [], rejected: [], model: { status: "unavailable", reason: MODEL_REASON } };
      const pick = (r: PipelineResult, style: StyleId) => r.outputs.find((o) => o.style === style && o.verdict !== "fail")?.image;

      const main = await run(spec, spec.main, entry);
      if (main) {
        const site = pick(main.r, catalog.sitePreset)!;
        await writeFile(join(dir, "main.webp"), await webp(site, SIZE));
        await writeFile(join(dir, "thumb.webp"), await webp(site, THUMB));
        for (const p of catalog.presets) {
          const img = pick(main.r, p);
          if (!img) continue;
          await writeFile(join(dir, `main-${p}.webp`), await webp(img, SIZE));
          entry.presets[p] = `/images/products/${spec.id}/main-${p}.webp`;
        }
        entry.main = { file: `/images/products/${spec.id}/main.webp`, source: main.source, verdict: main.r.verdict as "pass" | "warn", warnings: problems(main.r, "warn") };
        entry.thumb = `/images/products/${spec.id}/thumb.webp`;
        console.log(`  main ← ${main.source} (${main.r.verdict})`);
      }
      for (const slot of spec.variants) {
        const v = await run(spec, slot, entry);
        if (!v) continue;
        const n = entry.variants.length + 1;
        await writeFile(join(dir, `variant-${n}.webp`), await webp(pick(v.r, catalog.sitePreset)!, SIZE));
        entry.variants.push({ file: `/images/products/${spec.id}/variant-${n}.webp`, source: v.source, verdict: v.r.verdict as "pass" | "warn", warnings: problems(v.r, "warn") });
        console.log(`  variant-${n} ← ${v.source} (${v.r.verdict})`);
      }
      manifest[spec.id] = entry;
    }
  } finally {
    await segmenter.close?.();
  }

  const ordered = Object.fromEntries(Object.keys(manifest).sort().map((k) => [k, manifest[k]]));
  await writeFile(
    MANIFEST,
    JSON.stringify({ generatedBy: "npm run photo:catalog (local BiRefNet, no paid services)", segmenter: segmenter.id, products: ordered }, null, 2) + "\n",
  );
  const site: Record<string, { main: string; thumb: string; variants: string[]; model: string | null }> = {};
  for (const [id, e] of Object.entries(ordered))
    if (e.main && e.thumb) site[id] = { main: e.main.file, thumb: e.thumb, variants: e.variants.map((v) => v.file), model: e.model.status === "verified" ? e.model.file : null };
  await writeFile(
    SITE_MODULE,
    `/**\n * Generated by \`npm run photo:catalog\` from tools/photo/catalog.json. Do not edit by hand.\n * Real product photos, background replaced locally. model = verified GLB, or null (photo only).\n */\nexport type ProductImages = { main: string; thumb: string; variants: string[]; model: string | null };\n\n/** Flat backdrop colour of the photos, for the area around a letterboxed photo. */\nexport const PHOTO_BG = ${JSON.stringify(PRESET_BG[catalog.sitePreset] ?? "#FFFFFF")};\n\nexport const PRODUCT_IMAGES: Record<string, ProductImages> = ${JSON.stringify(site, null, 2)};\n`,
  );
  console.log(`\nWrote ${Object.keys(site).length} products with photos → ${OUT}`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
