/**
 * prepare-research.ts — web copies of the Research page images.
 *
 *   npm run research:images -- "<source folder>" [--force]
 *
 * Each image gets two copies, both to the shared spec in media.ts (MozJPEG q85):
 *   public/research/<name>.jpg       longest side 3000px — laptops, and any
 *     touch screen that shows it bigger than the small copy has pixels for
 *   public/research/1000/<name>.jpg  longest side 1000px — phones and tablets
 * A copy that already exists is skipped unless its source has changed since, or
 * --force is passed.
 * The manifest is then rebuilt from everything in public/research/, ordered by
 * the number in the filename.
 */

import * as fs from "node:fs";
import * as path from "node:path";
import sharp from "sharp";
import { byName, encode, isFresh, LONGEST_SIDE, mb, SOURCE_EXT } from "./media.ts";

const ROOT = path.resolve(import.meta.dirname, "..");
const OUT_DIR = path.join(ROOT, "public", "research");
/** For touch screens, the size of the Work images' canvas copy. */
const SMALL_LONGEST_SIDE = 1000;
const SMALL_DIR = path.join(OUT_DIR, String(SMALL_LONGEST_SIDE));
const MANIFEST_PATH = path.join(ROOT, "src", "research", "manifest.json");

const args = process.argv.slice(2);
const force = args.includes("--force");
const source = args.find((a) => !a.startsWith("--"));
if (!source) {
  console.error('Usage: npm run research:images -- "<source folder>" [--force]');
  process.exit(1);
}

fs.mkdirSync(SMALL_DIR, { recursive: true });

const files = fs
  .readdirSync(source)
  .filter((f) => SOURCE_EXT.test(f))
  .sort(byName);

for (const file of files) {
  const src = path.join(source, file);
  const name = `${path.parse(file).name}.jpg`;
  const copies = [
    { out: path.join(OUT_DIR, name), side: LONGEST_SIDE },
    { out: path.join(SMALL_DIR, name), side: SMALL_LONGEST_SIDE },
  ];
  for (const { out, side } of copies) {
    if (!force && isFresh(src, out)) {
      console.log(`skip  ${file}  ${side}px`);
      continue;
    }
    const started = performance.now();
    const info = await encode(src, out, side);
    const secs = ((performance.now() - started) / 1000).toFixed(1);
    console.log(`done  ${file}  ${info.width}×${info.height}  ${mb(fs.statSync(src).size)} → ${mb(info.size)}  ${secs}s`);
  }
}

type Entry = { url: string; smallUrl: string; smallWidth: number; width: number; height: number };
const manifest: Entry[] = [];
for (const file of fs
  .readdirSync(OUT_DIR)
  .filter((f) => f.endsWith(".jpg"))
  .sort(byName)) {
  const { width, height } = await sharp(path.join(OUT_DIR, file)).metadata();
  const small = path.join(SMALL_DIR, file);
  // From an earlier source folder, before there were small copies: made from the large one.
  if (!fs.existsSync(small)) await encode(path.join(OUT_DIR, file), small, SMALL_LONGEST_SIDE);
  const { width: smallWidth } = await sharp(small).metadata();
  manifest.push({
    url: `research/${file}`,
    smallUrl: `research/${SMALL_LONGEST_SIDE}/${file}`,
    smallWidth,
    width,
    height,
  });
}
fs.mkdirSync(path.dirname(MANIFEST_PATH), { recursive: true });
fs.writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`\nManifest: ${manifest.length} images → ${path.relative(ROOT, MANIFEST_PATH)}`);
