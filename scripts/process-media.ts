/**
 * process-media.ts — the processing in the cloud, for everything uploaded
 * through the admin:
 * - images: three web copies, made exactly as `npm run work:images` makes them
 *   (the same `encode` from media.ts: MozJPEG at 85, stepping down only to keep
 *   a copy under 1 MB, 3000 / 1500 / 1000px, never enlarged);
 * - previews: the pieces picked in the preview cutter, cut from the
 *   compressed video, joined and compressed the same way (processPreview);
 *   and, for every new video, an automatic preview from the pieces the cutter
 *   would suggest (planPreview);
 * - videos: compressed with HandBrake the way the owner does it by hand
 *   (4 Nov): the "Fast 2160p60 4K HEVC" preset with cropping set to none,
 *   capped at 2560 × 1440 ("2K", the cap turned for portrait videos: the
 *   preset alone squeezes a portrait 4K video into 2160 × 2160 with stretched
 *   pixels), plus "web optimized" so playback can start before the whole file
 *   has arrived (it only moves the file's index to the front);
 * - the splash (the intro video): at 2K like the videos, but H.264 at CRF 28,
 *   no sound, as it was made by hand (processSplash).
 *
 * Run by .github/workflows/process-media.yml every few minutes. It talks to
 * storage through the site's Worker (/api/pipeline/*, see worker/site.ts),
 * proving who it is with a token GitHub signs for the run, so no storage key
 * or password lives anywhere. One item at a time: read the queue, fetch the
 * original, make the copies, upload them, record the result. Video previews
 * are the Preview Cutter's (a separate queue). Originals are deleted from
 * storage ORIGINALS_KEEP_DAYS after upload (admin/originals.ts), so nothing
 * made after the first processing may need one.
 *
 * Locally, against `wrangler dev` with DEV_BYPASS (no GitHub token needed):
 *   PIPELINE_URL=http://localhost:8788 PIPELINE_DEV=1 node --experimental-strip-types scripts/process-media.ts
 * HANDBRAKE_CLI points at another HandBrakeCLI (or a stand-in) if needed.
 */

import { spawn } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream } from "node:stream/web";
import { blankFinder, cutDetector, isBlank, suggestPieces } from "../admin/pieces.ts";
import {
  type Copies,
  HANDBRAKE_PRESET,
  type ItemStatus,
  isVideo,
  keys,
  LOOP_SIDE,
  LOOP_SMALL_SIDE,
  type Piece,
  PREVIEW_MAX,
  type QueueEntry,
  SPLASH_CRF,
  VIDEO_LONG_SIDE,
  VIDEO_SHORT_SIDE,
} from "../admin/shared.ts";
import { encode, LONGEST_SIDE, mb } from "./media.ts";

const BASE = process.env.PIPELINE_URL ?? "https://rh.rh-3b6.workers.dev";
const HANDBRAKE = process.env.HANDBRAKE_CLI ?? "HandBrakeCLI";
// Compressed videos go up in pieces under the Worker's 100 MB request limit;
// R2 wants every piece but the last the same size.
const PART = Number(process.env.PIPELINE_PART_MB ?? 50) * 1024 * 1024;
const SIZES: [keyof Copies, number][] = [
  ["full", LONGEST_SIDE],
  ["mid", 1500],
  ["canvas", 1000],
];

// GitHub's token for this run, refreshed every few minutes (they're short-lived).
let token: { value: string; at: number } | null = null;
async function auth() {
  if (process.env.PIPELINE_DEV) return "dev";
  if (token && Date.now() - token.at < 4 * 60_000) return token.value;
  const url = process.env.ACTIONS_ID_TOKEN_REQUEST_URL;
  const request = process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
  if (!url || !request) throw new Error("No GitHub token: run this from the workflow (id-token: write).");
  const response = await fetch(`${url}&audience=rh-pipeline`, { headers: { authorization: `bearer ${request}` } });
  if (!response.ok) throw new Error(`GitHub token: ${response.status}`);
  token = { value: ((await response.json()) as { value: string }).value, at: Date.now() };
  return token.value;
}

async function call(method: string, route: string, body?: string | Buffer, contentType?: string) {
  const headers: Record<string, string> = { authorization: `Bearer ${await auth()}` };
  if (contentType) headers["content-type"] = contentType;
  const response = await fetch(`${BASE}${route}`, { method, headers, body });
  if (!response.ok) throw new Error(`${method} ${route}: ${response.status} ${await response.text()}`);
  return response;
}

const report = (entry: QueueEntry, status: Omit<ItemStatus, "at">) =>
  call(
    "POST",
    "/api/pipeline/status",
    JSON.stringify({
      project: entry.project,
      item: entry.item,
      preview: entry.type === "preview",
      version: entry.version,
      status,
    }),
    "application/json"
  );

// A file from storage, streamed to disk: originals run to hundreds of MB,
// videos to GBs.
async function download(key: string | undefined, dir: string) {
  if (!key) throw new Error("Nothing to make it from.");
  const src = path.join(dir, path.basename(key));
  const response = await call("GET", `/api/pipeline/source?key=${encodeURIComponent(key)}`);
  await pipeline(Readable.fromWeb(response.body as ReadableStream), fs.createWriteStream(src));
  return src;
}

// Runs a program to the end and returns what it printed; fails with the last
// of what it printed to its error stream.
function run(program: string, args: string[]) {
  return new Promise<string>((resolve, reject) => {
    const child = spawn(program, args);
    let out = "";
    let err = "";
    child.stdout.on("data", (chunk: Buffer) => {
      out += chunk.toString();
    });
    child.stderr.on("data", (chunk: Buffer) => {
      err = (err + chunk.toString()).slice(-4000);
    });
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve(out) : reject(new Error(`${program} exited ${code}: ${err.slice(-300)}`))));
  });
}

// A video's size as it's shown: phones often store portrait video landscape,
// with a rotation tag.
async function shownSize(file: string) {
  const probe = JSON.parse(
    await run("ffprobe", [
      "-v",
      "error",
      "-select_streams",
      "v:0",
      "-show_entries",
      "stream=width,height:stream_side_data=rotation:stream_tags=rotate",
      "-of",
      "json",
      file,
    ])
  ) as {
    streams: { width: number; height: number; side_data_list?: { rotation?: number }[]; tags?: { rotate?: string } }[];
  };
  const stream = probe.streams[0];
  const rotation = stream.side_data_list?.find((d) => d.rotation !== undefined)?.rotation ?? Number(stream.tags?.rotate ?? 0);
  const turned = Math.abs(rotation) % 180 === 90;
  return turned ? { width: stream.height, height: stream.width } : { width: stream.width, height: stream.height };
}

// HandBrake with the owner's settings, capped at 2K and turned to suit the
// video (see the top of this file).
async function compress(src: string, out: string, loop?: number) {
  const source = await shownSize(src);
  const portrait = source.height > source.width;
  const [long, short] = loop ? [loop, loop] : [VIDEO_LONG_SIDE, VIDEO_SHORT_SIDE];
  const [maxWidth, maxHeight] = portrait ? [short, long] : [long, short];
  await run(HANDBRAKE, [
    "--preset",
    HANDBRAKE_PRESET,
    "--crop",
    "0:0:0:0",
    "--maxWidth",
    String(maxWidth),
    "--maxHeight",
    String(maxHeight),
    // Square pixels: the preset fills the cap whatever the video's shape and
    // notes how to stretch it back, which the gallery and the stills don't read.
    // A 4:5 film came out 1440 × 2560 and showed squeezed to 9:16 (26 Dec).
    "--non-anamorphic",
    "--optimize",
    "-i",
    src,
    "-o",
    out,
  ]);
  return shownSize(out);
}

// A finished video up to storage, in pieces under the Worker's request limit.
async function uploadVideo(file: string, key: string) {
  const size = fs.statSync(file).size;
  const at = `/api/pipeline/upload?key=${encodeURIComponent(key)}`;
  const { uploadId } = (await (await call("POST", at)).json()) as { uploadId: string };
  const parts = [];
  const handle = fs.openSync(file, "r");
  try {
    for (let n = 1, offset = 0; offset < size; n++, offset += PART) {
      const piece = Buffer.alloc(Math.min(PART, size - offset));
      fs.readSync(handle, piece, 0, piece.length, offset);
      const response = await call("PUT", `${at}&uploadId=${encodeURIComponent(uploadId)}&part=${n}`, piece);
      parts.push(await response.json());
    }
  } finally {
    fs.closeSync(handle);
  }
  await call(
    "POST",
    `/api/pipeline/upload/complete?key=${encodeURIComponent(key)}&uploadId=${encodeURIComponent(uploadId)}`,
    JSON.stringify({ parts }),
    "application/json"
  );
}

// The three web copies of a picture, made and uploaded as for any image.
async function webCopies(entry: QueueEntry, src: string, dir: string) {
  const copies = {} as Copies;
  for (const [name, side] of SIZES) {
    const out = path.join(dir, `${name}.jpg`);
    await encode(src, out, side);
    const key = keys.web(entry.project, name, entry.item);
    await call("PUT", `/api/pipeline/copy?key=${encodeURIComponent(key)}`, fs.readFileSync(out), "image/jpeg");
    copies[name] = key;
  }
  return copies;
}

async function processVideo(entry: QueueEntry, dir: string) {
  const src = await download(entry.original, dir);
  const out = path.join(dir, "video.mp4");
  const started = Date.now();
  const { width, height } = await compress(src, out);
  console.log(
    `  ${width}×${height} ${mb(fs.statSync(src).size)} → ${mb(fs.statSync(out).size)} in ${Math.round((Date.now() - started) / 1000)}s`
  );
  const key = keys.video(entry.project, entry.item);
  await uploadVideo(out, key);
  // What its looping preview will be made of comes first: the still is the
  // loop's own first frame. A failure there leaves the video as it is, with a
  // still from its beginning.
  const plan = await planPreview(entry, out).catch((error) => {
    console.error(`  no automatic preview: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  });
  const copies = await stillCopies(entry, out, plan?.pieces ?? [], dir);
  await report(entry, { state: "done", video: key, width, height, copies });
  if (plan?.auto)
    await makePreview(entry, out, plan.pieces, dir, true).catch((error) =>
      console.error(`  no automatic preview: ${error instanceof Error ? error.message : String(error)}`)
    );
}

// The picture of a video that the gallery, the index and the strip show until
// it plays: the first frame of its looping preview, so nothing jumps as the
// loop starts, or the first one after it that isn't all black or white (26 Dec;
// it was the film's first frame, and 7 of the 40 films begin on black or
// white: empty rectangles in the gallery). From the compressed video, so it
// matches what plays.
async function stillCopies(entry: QueueEntry, video: string, pieces: Piece[], dir: string) {
  const still = path.join(dir, "still.png");
  const at = await clearFrame(video, pieces);
  // A hair before the frame, or rounding skips it.
  await run("ffmpeg", ["-y", "-v", "error", "-ss", String(Math.max(0, at - 0.002)), "-i", video, "-frames:v", "1", still]);
  return webCopies(entry, still, dir);
}

async function clearFrame(video: string, pieces: Piece[]) {
  const loop = pieces.length ? pieces : [{ s: 0, e: PREVIEW_MAX }];
  let at: number | null = null;
  for (const piece of loop) {
    await smallFrames(video, (luma, t) => {
      if (at === null && !isBlank(luma)) at = t;
      return at === null;
    }, piece);
    if (at !== null) return at;
  }
  return loop[0].s;
}

// A preview, as the owner decided (2 Nov): the pieces picked in the Preview
// Cutter cut from the compressed video (the owner, 5 Nov; it was the original
// until then) and joined without loss (frame-exact, so a lossless
// intermediate rather than a stream copy, which can only cut on keyframes),
// then a HandBrake encode with the same settings as the video, but no larger
// than LOOP_SIDE, and a small one (LOOP_SMALL_SIDE).
// No sound: previews loop silently.
async function makePreview(entry: QueueEntry, src: string, pieces: Piece[], dir: string, auto: boolean) {
  const joined = path.join(dir, "joined.mkv");
  const out = path.join(dir, "preview.mp4");
  const started = Date.now();
  const trims = pieces.map((p, i) => `[0:v]trim=start=${p.s}:end=${p.e},setpts=PTS-STARTPTS[p${i}]`);
  const filter = `${trims.join(";")};${pieces.map((_, i) => `[p${i}]`).join("")}concat=n=${pieces.length}:v=1:a=0[out]`;
  await run("ffmpeg", [
    "-y",
    "-v",
    "error",
    "-i",
    src,
    "-filter_complex",
    filter,
    "-map",
    "[out]",
    "-an",
    "-c:v",
    "libx264",
    "-qp",
    "0",
    "-preset",
    "ultrafast",
    joined,
  ]);
  const { width, height } = await compress(joined, out, LOOP_SIDE);
  const outSmall = path.join(dir, "preview-small.mp4");
  await compress(joined, outSmall, LOOP_SMALL_SIDE);
  const seconds = pieces.reduce((t, p) => t + p.e - p.s, 0);
  console.log(
    `  ${auto ? "automatic " : ""}preview ${seconds.toFixed(1)}s from ${pieces.length} pieces, ${width}×${height} ${mb(fs.statSync(out).size)}, small ${mb(fs.statSync(outSmall).size)}, in ${Math.round((Date.now() - started) / 1000)}s`
  );
  const key = keys.preview(entry.project, entry.item);
  const small = keys.previewSmall(entry.project, entry.item);
  await uploadVideo(outSmall, small);
  await uploadVideo(out, key);
  // With which parts of the film it shows, so the site can go from one to the
  // other at the same moment: from the first frame in each to the end of the
  // last, as a piece may be put down between two frames. Made from pieces saved by hand it begins on
  // another frame than the still, so that's made again too.
  if (!auto) await stillCopies(entry, src, pieces, dir);
  await report(
    { ...entry, type: "preview" },
    { state: "done", video: key, small, width, height, pieces: await framesIn(src, pieces), ...(auto ? { auto: true } : { still: true }) }
  );
}

async function framesIn(video: string, pieces: Piece[]): Promise<Piece[]> {
  const times = await frameTimes(video);
  return pieces.map((piece) => {
    const first = times.findIndex((t) => t >= piece.s - 1e-6);
    const after = times.findIndex((t) => t >= piece.e - 1e-6);
    if (first < 0) return piece;
    return { s: times[first], e: after < 0 ? piece.e : times[after] };
  });
}

// A preview saved in the cutter.
async function processPreview(entry: QueueEntry, dir: string) {
  const pieces = entry.pieces ?? [];
  if (!pieces.length) throw new Error("No pieces saved.");
  const src = await download(keys.video(entry.project, entry.item), dir);
  await makePreview(entry, src, pieces, dir, false);
}

// When each frame of a video (or a piece of it) shows, in seconds.
async function frameTimes(file: string, piece?: Piece) {
  const listed = await run("ffprobe", [
    "-v",
    "error",
    "-select_streams",
    "v:0",
    "-show_entries",
    "packet=pts_time",
    "-of",
    "csv=p=0",
    file,
  ]);
  return listed
    .split("\n")
    .map((line) => Number.parseFloat(line))
    .filter(Number.isFinite)
    .sort((a, b) => a - b)
    .filter((t) => !piece || (t >= piece.s - 1e-6 && t < piece.e - 1e-6));
}

// Runs through a video (or a piece of it) as the preview cutter does: every
// frame at 64×36 in grey, each with its own time. `each` returns false to stop.
// The times are the file's: counted off at the average rate, those of a film
// whose frames aren't evenly spaced (PR-07, filmed on a phone) drifted.
async function smallFrames(file: string, each: (luma: Uint8Array, t: number) => boolean | void, piece?: Piece) {
  const W = 64;
  const H = 36;
  const times = await frameTimes(file, piece);
  const seek = piece ? ["-ss", String(Math.max(0, (times[0] ?? piece.s) - 0.002))] : [];
  await new Promise<void>((resolve, reject) => {
    const child = spawn("ffmpeg", [
      "-v",
      "error",
      ...seek,
      "-i",
      file,
      "-vf",
      `scale=${W}:${H},format=gray`,
      "-fps_mode",
      "passthrough",
      "-frames:v",
      String(Math.max(1, times.length)),
      "-f",
      "rawvideo",
      "pipe:1",
    ]);
    let pending = Buffer.alloc(0);
    let frame = 0;
    let stopped = false;
    child.stdout.on("data", (chunk: Buffer) => {
      if (stopped) return;
      pending = Buffer.concat([pending, chunk]);
      while (!stopped && pending.length >= W * H && frame < times.length) {
        stopped = each(pending.subarray(0, W * H), times[frame]) === false;
        pending = pending.subarray(W * H);
        frame++;
      }
      if (stopped) child.kill();
    });
    child.on("error", reject);
    child.on("close", (code) => (stopped || code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code} reading frames`))));
  });
}

// A video's cuts, found the way the preview cutter finds them (admin/pieces.ts):
// each frame compared with the one before; and where there's nothing to see.
async function findCuts(file: string) {
  const probe = JSON.parse(
    await run("ffprobe", [
      "-v",
      "error",
      "-select_streams",
      "v:0",
      "-show_entries",
      "stream=avg_frame_rate:format=duration",
      "-of",
      "json",
      file,
    ])
  ) as { streams: { avg_frame_rate: string }[]; format: { duration: string } };
  const [num, den] = probe.streams[0].avg_frame_rate.split("/").map(Number);
  const fps = den ? num / den : num || 30;
  const duration = Number(probe.format.duration);
  const detect = cutDetector(fps);
  const blank = blankFinder();
  const cuts: number[] = [];
  await smallFrames(file, (luma, t) => {
    const cut = detect(luma, t);
    if (cut !== null) cuts.push(cut);
    blank.frame(luma, t);
  });
  return { cuts, duration, blanks: blank.done(duration) };
}

// Every video gets a preview straight away, from the pieces the cutter would
// suggest, so something shows on the site before anyone makes one by hand (the
// owner, 2 Nov). Pieces saved by hand are never replaced: the site's door
// refuses the automatic plan then, and says which they are.
async function planPreview(entry: QueueEntry, compressed: string): Promise<{ pieces: Piece[]; auto: boolean } | null> {
  const { cuts, duration, blanks } = await findCuts(compressed);
  const pieces = suggestPieces(cuts, duration, blanks);
  if (!pieces.length) return null;
  const response = await call(
    "PUT",
    "/api/pipeline/plan",
    JSON.stringify({ project: entry.project, item: entry.item, cuts, blanks, pieces }),
    "application/json"
  );
  const kept = (await response.json()) as { skipped: boolean; pieces?: Piece[] };
  if (!kept.skipped) return { pieces, auto: true };
  console.log("  preview made by hand already: no automatic one");
  return { pieces: kept.pieces ?? pieces, auto: false };
}

// A new splash video (see SPLASH_CRF in admin/shared.ts): fitted inside 2K,
// turned to suit it (2560 × 1440, or 1440 × 2560 for portrait), never
// enlarged, sides kept even; H.264 so every browser plays it, slow preset; its
// index moved to the front so it starts before it has all arrived.
async function processSplash(entry: QueueEntry, dir: string) {
  const src = await download(entry.original, dir);
  const out = path.join(dir, "splash.mp4");
  const [L, S] = [VIDEO_LONG_SIDE, VIDEO_SHORT_SIDE];
  const started = Date.now();
  await run("ffmpeg", [
    "-y",
    "-v",
    "error",
    "-i",
    src,
    "-vf",
    `scale='if(gte(iw,ih),min(${L},iw),min(${S},iw))':'if(gte(iw,ih),min(${S},ih),min(${L},ih))':force_original_aspect_ratio=decrease:force_divisible_by=2`,
    "-c:v",
    "libx264",
    "-preset",
    "slow",
    "-crf",
    String(SPLASH_CRF),
    "-pix_fmt",
    "yuv420p",
    "-an",
    "-movflags",
    "+faststart",
    out,
  ]);
  const { width, height } = await shownSize(out);
  console.log(
    `  splash ${width}×${height} ${mb(fs.statSync(src).size)} → ${mb(fs.statSync(out).size)} in ${Math.round((Date.now() - started) / 1000)}s`
  );
  const key = keys.splashVideo(entry.item);
  await uploadVideo(out, key);
  await report(entry, { state: "done", video: key, width, height });
}

async function processImage(entry: QueueEntry, dir: string) {
  const src = await download(entry.original, dir);

  const copies = {} as Copies;
  let size = { width: 0, height: 0 };
  for (const [name, side] of SIZES) {
    const out = path.join(dir, `${name}.jpg`);
    const result = await encode(src, out, side);
    if (name === "full") size = { width: result.width, height: result.height };
    const key = keys.web(entry.project, name, entry.item);
    await call("PUT", `/api/pipeline/copy?key=${encodeURIComponent(key)}`, fs.readFileSync(out), "image/jpeg");
    copies[name] = key;
    console.log(`  ${name} ${result.width}×${result.height} ${mb(result.size)} q${result.quality}`);
  }
  await report(entry, { state: "done", copies, ...size });
}

const queue = (await (await call("GET", "/api/pipeline/queue")).json()) as QueueEntry[];
console.log(`${queue.length} queued`);

for (const entry of queue) {
  console.log(
    `${entry.type === "splash" ? "splash" : entry.project} / ${entry.file}${entry.type === "preview" ? " (preview)" : ""}`
  );
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rh-"));
  try {
    await report(entry, { state: "processing" });
    // Entries from before videos were processed carry no type.
    const type = entry.type ?? (isVideo(entry.file) ? "video" : "image");
    await (type === "splash"
      ? processSplash(entry, dir)
      : type === "preview"
        ? processPreview(entry, dir)
        : type === "video"
          ? processVideo(entry, dir)
          : processImage(entry, dir));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`  failed: ${message}`);
    await report(entry, { state: "failed", message: message.slice(0, 300) }).catch(() => {});
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
