/**
 * Batch CLI:  npm run photo -- <files or folders...> [options]
 * See tools/photo/README.md for options, environment variables and costs.
 */
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { basename, extname, join, resolve } from "node:path";
import { processImage, type MaskCache, type PipelineOptions, type PipelineResult } from "./pipeline";
import { makeSceneGenerator, makeSegmenter } from "./providers";
import { parseStyles } from "./styles";
import { PipelineError, type Box, type Ratio, type ShadowMode } from "./types";

const EXTENSIONS = new Set([".heic", ".heif", ".jpg", ".jpeg", ".png", ".webp", ".tif", ".tiff", ".avif"]);
const RATIOS: Ratio[] = ["1:1", "4:5", "16:9"];

const HELP = `Product photo studio — turns product photos into studio shots without altering the product.

Usage: npm run photo -- <files or folders...> [options]

  --styles <list>        white,minimal,luxury,lifestyle (or A,B,C,D)       [white]
  --ratios <list>        1:1,4:5,16:9                                       [1:1]
  --size <px>            long side of exports                               [2048]
  --format <f>           webp | png | jpeg                                   [webp]
  --segmenter <id>       fal | photoroom | local                            [fal]
  --scene-provider <id>  fal | photoroom (for lifestyle)                    [fal]
  --scene "<text>"       lifestyle scene description (English)
  --shadow <mode>        flatlay | standing | none                          [flatlay]
  --fill <0..0.88>       share of the frame the product fills               [0.78]
  --straighten           straighten a slightly tilted product (≤10°)
  --hint x,y,w,h         box around the product, in source pixels (one input only)
  --out <dir>            output folder                                      [photo-out]
  --concurrency <n>      photos processed in parallel                       [2]
  --debug                also save the detected masks next to the results
`;

function parseArgs(argv: string[]) {
  const inputs: string[] = [];
  const flags: Record<string, string | true> = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const k = a.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith("--")) flags[k] = true;
      else flags[k] = argv[++i];
    } else inputs.push(a);
  }
  return { inputs, flags };
}

function str(flags: Record<string, string | true>, k: string, def: string): string {
  const v = flags[k];
  if (v === true) throw new Error(`--${k} needs a value.`);
  return v ?? def;
}

async function collect(inputs: string[]): Promise<string[]> {
  const files: string[] = [];
  for (const input of inputs) {
    const p = resolve(input);
    const s = await stat(p).catch(() => null);
    if (!s) throw new Error(`Not found: ${input}`);
    if (s.isDirectory()) {
      for (const f of (await readdir(p)).sort()) if (EXTENSIONS.has(extname(f).toLowerCase())) files.push(join(p, f));
    } else files.push(p);
  }
  return files;
}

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

function report(file: string, r: PipelineResult, written: Record<string, string>) {
  return {
    file,
    verdict: r.verdict,
    source: r.source,
    tone: r.tone,
    tilt: r.tilt,
    checks: r.checks,
    outputs: r.outputs.map((o) => ({ style: o.style, ratio: o.ratio, size: `${o.width}x${o.height}`, verdict: o.verdict, file: written[`${o.style}|${o.ratio}`] ?? null, checks: o.checks })),
    timings: r.timings,
  };
}

async function main() {
  for (const f of [".env.local", ".env"]) if (existsSync(f)) process.loadEnvFile(f);
  const { inputs, flags } = parseArgs(process.argv.slice(2));
  if (flags.help || inputs.length === 0) {
    console.log(HELP);
    process.exit(inputs.length === 0 && !flags.help ? 1 : 0);
  }

  const styles = parseStyles(str(flags, "styles", "white"));
  const ratios = str(flags, "ratios", "1:1").split(",").map((r) => {
    if (!RATIOS.includes(r.trim() as Ratio)) throw new Error(`Unknown ratio "${r}". Use 1:1, 4:5 or 16:9.`);
    return r.trim() as Ratio;
  });
  const format = str(flags, "format", "webp") as PipelineOptions["format"];
  if (!["webp", "png", "jpeg"].includes(format!)) throw new Error("--format must be webp, png or jpeg.");
  const shadow = str(flags, "shadow", "flatlay") as ShadowMode;
  if (!["flatlay", "standing", "none"].includes(shadow)) throw new Error("--shadow must be flatlay, standing or none.");
  const size = Number(str(flags, "size", "2048"));
  if (!Number.isInteger(size) || size < 512 || size > 6000) throw new Error("--size must be an integer between 512 and 6000.");
  const fill = Number(str(flags, "fill", "0.78"));
  if (!(fill > 0.2 && fill <= 0.88)) throw new Error("--fill must be between 0.2 and 0.88.");
  let hint: Box | undefined;
  if (flags.hint) {
    const [x, y, w, h] = str(flags, "hint", "").split(",").map(Number);
    if ([x, y, w, h].some((v) => !Number.isFinite(v)) || w <= 0 || h <= 0) throw new Error("--hint must be x,y,w,h in pixels.");
    hint = { x, y, w, h };
  }
  const files = await collect(inputs);
  if (hint && files.length > 1) throw new Error("--hint only makes sense for a single photo.");
  if (files.length === 0) throw new Error("No supported images found.");

  const outDir = resolve(str(flags, "out", "photo-out"));
  const options: PipelineOptions = {
    styles,
    ratios,
    format,
    shadow,
    fill,
    longSide: size,
    hint,
    straighten: flags.straighten === true,
    scene: flags.scene ? str(flags, "scene", "") : undefined,
    segmenter: makeSegmenter(str(flags, "segmenter", "fal")),
    sceneGenerator: styles.includes("lifestyle") ? makeSceneGenerator(str(flags, "scene-provider", "fal")) : undefined,
    cache: fileCache(resolve(".photo-cache", "masks")),
    debug: flags.debug === true,
  };
  const concurrency = Math.max(1, Math.min(8, Number(str(flags, "concurrency", "2")) || 2));

  console.log(`${files.length} photo(s) → ${outDir}  [${styles.join(", ")}] × [${ratios.join(", ")}] via ${options.segmenter.id}`);
  const summary = { pass: 0, warn: 0, fail: 0 };
  let next = 0;
  let stopped = "";
  const worker = async () => {
    while (next < files.length) {
      const file = files[next++];
      const name = basename(file, extname(file));
      try {
        const result = await processImage(await readFile(file), { ...options, log: (m) => console.log(`  ${name}: ${m}`) });
        const dir = result.verdict === "fail" ? join(outDir, "_rejected", name) : join(outDir, name);
        await mkdir(dir, { recursive: true });
        const written: Record<string, string> = {};
        for (const o of result.outputs) {
          if (o.image.length === 0) continue;
          const f = `${name}__${o.style}__${o.ratio.replace(":", "x")}${o.verdict === "fail" ? "__REJECTED" : ""}.${o.format === "jpeg" ? "jpg" : o.format}`;
          await writeFile(join(dir, f), o.image);
          written[`${o.style}|${o.ratio}`] = f;
        }
        for (const [k, png] of Object.entries(result.debug)) await writeFile(join(dir, `_debug_${k}.png`), png);
        await writeFile(join(dir, "report.json"), JSON.stringify(report(file, result, written), null, 2));
        summary[result.verdict]++;
        const problems = [...result.checks, ...result.outputs.flatMap((o) => o.checks)].filter((c) => c.severity !== "pass");
        const uniq = [...new Map(problems.map((c) => [c.id + c.message, c])).values()];
        console.log(`${result.verdict.toUpperCase().padEnd(4)} ${name} (${(result.timings.total / 1000).toFixed(1)}s)${uniq.map((c) => `\n       ${c.severity}: ${c.message}`).join("")}`);
      } catch (e) {
        const msg = e instanceof PipelineError ? e.message : (e as Error).stack ?? String(e);
        if (e instanceof PipelineError && (e.code === "missing_key" || e.code === "provider_auth")) {
          stopped = msg;
          next = files.length; // stop the other workers too
          break;
        }
        summary.fail++;
        console.log(`FAIL ${name}: ${msg}`);
        await mkdir(join(outDir, "_rejected", name), { recursive: true });
        await writeFile(join(outDir, "_rejected", name, "report.json"), JSON.stringify({ file, verdict: "fail", error: msg }, null, 2));
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, files.length) }, worker));
  if (stopped) console.log(`\nStopped: ${stopped}`);
  console.log(`\nDone: ${summary.pass} passed, ${summary.warn} with warnings, ${summary.fail} rejected (see _rejected/*/report.json).`);
  // exitCode (not exit()) lets sharp's worker threads shut down cleanly on Windows.
  process.exitCode = stopped || (summary.fail > 0 && summary.pass + summary.warn === 0) ? 1 : 0;
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 2;
});
