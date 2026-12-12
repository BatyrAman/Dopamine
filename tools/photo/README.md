# Product photo studio (`tools/photo`)

Turns ordinary phone photos of products into studio-style catalogue shots: the background is replaced, a soft
shadow is added, the light is corrected, and the product is framed for 1:1, 4:5 or 16:9.
It is a local command-line tool. It is not part of the website bundle, and Vercel does not run it.

**The product is never redrawn.** AI models only supply a **mask** (where the product is) and, for the
lifestyle style, a **background**. Every product pixel comes from your original photo. The only changes to
them are global brightness and white-balance correction (with hard limits), rotation and scaling, and mild
sharpening. Quality control measures this on every image. If it cannot confirm it, the image goes to
`_rejected/` with the reason, and is not delivered.

## Quick start

```bash
npm install
# put your fal.ai key in .env.local (git-ignored):  FAL_KEY=...
npm run photo -- "path/to/photos" --styles white,minimal --ratios 1:1,4:5
```

Results go to `photo-out/<photo name>/`, with a `report.json` per photo. Rejected photos go to
`photo-out/_rejected/<photo name>/`, with the report that explains why.

## Styles

| Style | Alias | Background | How it is made |
|---|---|---|---|
| `white` | A | Pure `#FFFFFF`, soft contact shadow (e-commerce) | drawn in code |
| `minimal` | B | Warm off-white gradient, soft shadow | drawn in code |
| `luxury` | C | Charcoal, directional falloff, deep shadow | drawn in code |
| `lifestyle` | D | Realistic scene from `--scene "<English text>"` | AI scene, original product pasted back on top |

Styles A–C cannot have AI artifacts in the background, because the background is drawn in code, not generated.
For D, QC also reports when the generator redrew the product area (`scene.alignment`). The original
product still goes on top, but check the edges of those images by eye.

## Options

```
--styles white,minimal,luxury,lifestyle (or A,B,C,D)      [white]
--ratios 1:1,4:5,16:9                                     [1:1]
--size <px>            long side of the export            [2048]
--format webp|png|jpeg                                    [webp]
--segmenter fal|photoroom|local                           [fal]
--scene-provider fal|photoroom (lifestyle only)           [fal]
--scene "<text>"       lifestyle scene, English
--shadow flatlay|standing|none                            [flatlay]
--fill <0.2..0.88>     share of the frame the product fills [0.78]
--straighten           straighten a product tilted ≤10° (larger angles are kept as intentional)
--hint x,y,w,h         box around the product in source pixels, when the photo has several objects
--out <dir>            [photo-out]
--concurrency <n>      [2]
--debug                also save the raw and cleaned masks
```

Input formats: HEIC/HEIF (iPhone), JPEG, PNG, WebP, TIFF, AVIF. Max 80 MB / 60 MP.

## Environment variables

Read from the shell or from `.env.local` / `.env` in the project root. Both files are git-ignored.
They are only needed for this tool. The website needs no environment variables.

| Variable | Needed for | Where to get it |
|---|---|---|
| `FAL_KEY` | `--segmenter fal` (default) and `--scene-provider fal` | fal.ai → Dashboard → Keys |
| `PHOTOROOM_API_KEY` | `--segmenter photoroom`, `--scene-provider photoroom` | Photoroom → API dashboard. The AI-background feature needs a plan that includes the Image Editing API v2. |

`--segmenter local` needs no key and costs nothing. It keys out a plain, evenly coloured backdrop such as paper or a
studio sweep. It is a heuristic, not a model, so its results are checked more strictly: any doubt about the
cut-out rejects the photo. It fails on textured or glossy surfaces, and on products whose colour matches the
backdrop (for example white fur on a white table). Use `fal` for those.

## Services used

| Step | Service | Endpoint |
|---|---|---|
| Segmentation | fal.ai BiRefNet v2 (`General Use (Heavy)`, 2048² operating resolution, `mask_only`) | `POST https://fal.run/fal-ai/birefnet/v2` |
| Segmentation (alt.) | Photoroom Image Editing v2, `removeBackground`, `outputSize=originalImage` | `POST https://image-api.photoroom.com/v2/edit` |
| Lifestyle scene | fal.ai Bria Product Shot, `placement_type=original` | `POST https://fal.run/fal-ai/bria/product-shot` |
| Lifestyle scene (alt.) | Photoroom `background.prompt` | `POST https://image-api.photoroom.com/v2/edit` |

Rejected requests (bad key, no credits, bad input: HTTP 4xx) are not retried. 429 and 5xx responses are
retried twice with back-off. A missing key stops the whole batch.

## Cost per photo

- **One segmentation call per photo**, cached in `.photo-cache/masks/` by file hash, segmenter and working size.
  All styles and ratios of that photo reuse the cached mask. Re-running is free.
- Styles A–C make no other API calls.
- `lifestyle` makes **one scene call per ratio**.
- Check the current per-call prices on the fal.ai and Photoroom pricing pages. They are not hard-coded here.

## Pipeline

`validate → segment → choose the product → mask checks → tone (global, bounded) → edge colour clean-up →
straighten (optional) → per ratio: frame → per style: background + shadow / scene → composite → QC → encode`

| File | Role |
|---|---|
| `pipeline.ts` | orchestration |
| `providers.ts` | fal / Photoroom / local segmenters and scene generators |
| `mask.ts` | components, product choice, hole filling, tilt, gap detection |
| `tone.ts` | white balance plus a luminance-only tone curve (keeps every pixel's hue and saturation) |
| `compose.ts` | framing, shadows, compositing, edge decontamination |
| `styles.ts` | backgrounds |
| `qc.ts` | validation and quality checks |
| `ops.ts` | sharp / HEIC I/O |

## Quality checks (in `report.json`)

| Check | Fails when |
|---|---|
| `input.resolution`, `input.sharpness` | short side < 800 px, or the photo is badly blurred |
| `segment.*` | no product; several similar products and no `--hint`; product cut by the frame; background not separated |
| `mask.edges`, `mask.gaps` | fuzzy mask, or chunks of the product missing from the cut-out |
| `colour.chromaticity`, `colour.hue` | the light correction changed the product's colours (not just brightness) |
| `product.fidelity` | final product pixels differ from the original (repainting, hallucination, bad paste-back) |
| `geometry.proportions`, `geometry.framing` | product stretched, or cropped by the frame |
| `product.resolution` | product enlarged more than 2× (a warning above 1.3×) |
| `background.clean` | unexpected pixels in a drawn background |

What it does **not** do:

- No perspective correction of soft, non-flat products. It would mean inventing pixels.
- No AI relighting of the product. That repaints it.
- No upscaling or "detail enhancement" models.

Photograph from straight above, or straight on, for the best results.

## Tests

`npm test` runs them with the rest of the project. They use synthetic photos and mocked providers, so they need
no keys and no network.
