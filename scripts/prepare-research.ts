/**
 * prepare-research.ts — web copies of the Research page images.
 *
 *   npm run research:images -- "<source folder>" [--force]
 *
 * Each image gets three copies, all to the shared spec in media.ts (MozJPEG q85):
 *   public/research/<name>.jpg       longest side 3000px — laptops
 *   public/research/1000/<name>.jpg  longest side 1000px — tablets, and phones
 *     held sideways or zoomed in
 *   public/research/420/<name>.jpg   420px wide — phones held upright
 * A touch screen gets the smallest that's sharp there, the 3000px one included
 * (src/research/index.tsx, fileFor). A copy that already exists is skipped
 * unless its source has changed since, or --force is passed.
 * The manifest is then rebuilt from everything in public/research/, ordered by
 * the number in the filename.
 */

import * as fs from "node:fs";
import * as path from "node:path";
import sharp from "sharp";
import { byName, encode, isFresh, LONGEST_SIDE, mb, SOURCE_EXT } from "./media.ts";

const ROOT = path.resolve(import.meta.dirname, "..");
const OUT_DIR = path.join(ROOT, "public", "research");
/** Tablets: the size of the Work images' canvas copy. */
const TABLET_LONGEST_SIDE = 1000;
const TABLET_DIR = path.join(OUT_DIR, String(TABLET_LONGEST_SIDE));
/** Phones: as wide as a column of the page's waterfall gets on one held upright
 *  (418 pixels, on a 412px screen at 3.5x), whatever the image's shape. */
const PHONE_WIDTH = 420;
const PHONE_DIR = path.join(OUT_DIR, String(PHONE_WIDTH));
const MANIFEST_PATH = path.join(ROOT, "src", "research", "manifest.json");

const args = process.argv.slice(2);
const force = args.includes("--force");
const source = args.find((a) => !a.startsWith("--"));
if (!source) {
  console.error('Usage: npm run research:images -- "<source folder>" [--force]');
  process.exit(1);
}

fs.mkdirSync(TABLET_DIR, { recursive: true });
fs.mkdirSync(PHONE_DIR, { recursive: true });

const files = fs
  .readdirSync(source)
  .filter((f) => SOURCE_EXT.test(f))
  .sort(byName);

for (const file of files) {
  const src = path.join(source, file);
  const name = `${path.parse(file).name}.jpg`;
  const full = path.join(OUT_DIR, name);
  // The phone's copy is sized by its width: its longest side, from the shape of
  // the full-size one, which is made first.
  const phoneSide = async () => {
    const { width, height } = await sharp(full).metadata();
    return Math.ceil((PHONE_WIDTH * Math.max(width, height)) / width);
  };
  const copies = [
    { out: full, side: async () => LONGEST_SIDE },
    { out: path.join(TABLET_DIR, name), side: async () => TABLET_LONGEST_SIDE },
    { out: path.join(PHONE_DIR, name), side: phoneSide },
  ];
  for (const { out, side } of copies) {
    if (!force && isFresh(src, out)) {
      console.log(`skip  ${path.relative(OUT_DIR, out)}`);
      continue;
    }
    const started = performance.now();
    const info = await encode(src, out, await side());
    const secs = ((performance.now() - started) / 1000).toFixed(1);
    console.log(`done  ${file}  ${info.width}×${info.height}  ${mb(fs.statSync(src).size)} → ${mb(info.size)}  ${secs}s`);
  }
}

/** `copies`: the smaller ones, narrowest first. */
type Entry = { url: string; width: number; height: number; copies: { url: string; width: number }[] };
const manifest: Entry[] = [];
for (const file of fs
  .readdirSync(OUT_DIR)
  .filter((f) => f.endsWith(".jpg"))
  .sort(byName)) {
  const { width, height } = await sharp(path.join(OUT_DIR, file)).metadata();
  const copies: Entry["copies"] = [];
  for (const dir of [PHONE_DIR, TABLET_DIR]) {
    // Missing for an image from a source folder last run before there were smaller copies.
    const copy = path.join(dir, file);
    if (!fs.existsSync(copy)) continue;
    copies.push({ url: `research/${path.basename(dir)}/${file}`, width: (await sharp(copy).metadata()).width });
  }
  manifest.push({ url: `research/${file}`, width, height, copies });
}
fs.mkdirSync(path.dirname(MANIFEST_PATH), { recursive: true });
fs.writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`\nManifest: ${manifest.length} images → ${path.relative(ROOT, MANIFEST_PATH)}`);
