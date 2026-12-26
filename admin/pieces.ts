/**
 * pieces.ts — how a video's preview pieces are suggested, and how its cuts are
 * found: one set of rules for the preview cutter in the browser
 * (admin/src/cutter-core.ts) and the automatic previews made in the cloud
 * (scripts/process-media.ts), so an automatic preview is exactly what the
 * cutter would have suggested.
 *
 * The rules, from the Preview Cutter artifact (the owner, 1–2 Nov): two pieces
 * (the join between them and the restart give the loop its two cuts), placed a
 * quarter and three fifths of the way through; with cuts, each starts on the
 * first frame of a shot and stays inside it, up to 4 s each and 10 s in all;
 * with none, two 4 s pieces (shorter in a short video) at those same places;
 * where it cuts so fast that its shots can't hold them (PR-07, seven cuts a
 * second), pieces of several shots, from one cut to another.
 * None begins on a black or white frame (26 Dec): it moves on to the first
 * frame there's something to see in, as the loop's first frame is also the
 * picture the gallery and the index show of the video.
 */

import { PIECE_MIN, PREVIEW_MAX, type Piece } from "./shared.ts";

const SUGGEST_AT = [0.25, 0.6]; // where the suggested pieces sit, as a share of the video
const SUGGEST_LEN = 4; // longest suggested piece, s

// A cut: a frame difference above CUT_MIN and CUT_RATIO times the median of
// the last few frames (so one cut doesn't hide another a few frames later).
const CUT_MIN = 0.1;
const CUT_RATIO = 3;
const RECENT = 8;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** The shots long enough to hold a piece: each from a cut (or the start) to the next (or the end). */
export function shots(cuts: number[], duration: number): Piece[] {
  const b = [0, ...cuts, duration];
  const out: Piece[] = [];
  for (let i = 0; i < b.length - 1; i++) if (b[i + 1] - b[i] >= PIECE_MIN) out.push({ s: b[i], e: b[i + 1] });
  return out;
}

/** The two pieces a video opens with in the cutter, and its automatic preview.
 *  `blanks`: where it's all black or white (blankFinder), so none begins there. */
export function suggestPieces(cuts: number[], duration: number, blanks: Piece[] = []): Piece[] {
  const pieces = suggest(cuts, duration, blanks);
  // Hardly anything but black or white: the pieces it would have had anyway.
  return pieces.length || !blanks.length ? pieces : suggest(cuts, duration, []);
}

function suggest(cuts: number[], duration: number, blanks: Piece[]): Piece[] {
  const clear = (t: number) => blanks.find((b) => t >= b.s - 1e-6 && t < b.e - 1e-6)?.e ?? t;
  if (!cuts.length) {
    const len = Math.min(SUGGEST_LEN, duration / 4);
    if (len < PIECE_MIN) {
      const s = clear(0) < duration - PIECE_MIN ? clear(0) : 0;
      return [{ s, e: Math.min(duration, s + PREVIEW_MAX) }];
    }
    const [a, b] = SUGGEST_AT.map((f) => clear(clamp(f * duration, 0, duration - len)));
    // Black from here to the end: no piece.
    const fits = (s: number, l: number) => (duration - s < PIECE_MIN ? [] : [{ s, e: Math.min(duration, s + l) }]);
    if (b - a > len || b === a + len) return [...fits(a, len), ...fits(b, len)];
    // Black until so late that the first runs into the second, and there would
    // be no cut between them: both in what's left, apart.
    const left = duration - a;
    const l = Math.min(SUGGEST_LEN, left / 2.5);
    return [...fits(a, l), ...fits(clear(a + SUGGEST_AT[1] * left), l)];
  }
  // A shot that opens on black begins where it's no longer that.
  const all = shots(cuts, duration)
    .map((sh) => ({ s: clear(sh.s), e: sh.e }))
    .filter((sh) => sh.e - sh.s >= PIECE_MIN);
  let pool = all.filter((sh) => sh.e - sh.s >= 1);
  if (pool.length < SUGGEST_AT.length) pool = all;
  const picks: Piece[] = [];
  for (const f of SUGGEST_AT) {
    const target = f * duration;
    const pick = pool.filter((sh) => !picks.includes(sh)).sort((a, b) => Math.abs(a.s - target) - Math.abs(b.s - target))[0];
    if (pick) picks.push(pick);
  }
  for (const f of SUGGEST_AT) if (picks.length < SUGGEST_AT.length) picks.push(...several(cuts, duration, clear, f * duration, picks));
  picks.sort((a, b) => a.s - b.s);
  let room = PREVIEW_MAX;
  return picks
    .map((sh) => {
      const len = Math.min(SUGGEST_LEN, sh.e - sh.s, room);
      room -= len;
      return { s: sh.s, e: sh.s + len };
    })
    .filter((p) => p.e - p.s >= PIECE_MIN);
}

/** A piece of several shots near `target`, clear of the others: from the first
 *  frame of one to the last of another. None where there's no room. */
function several(cuts: number[], duration: number, clear: (t: number) => number, target: number, taken: Piece[]): Piece[] {
  const starts = [0, ...cuts].map(clear).filter((s) => !taken.some((p) => s >= p.s - 1e-6 && s < p.e - 1e-6));
  for (const s of starts.sort((a, b) => Math.abs(a - target) - Math.abs(b - target))) {
    const room = Math.min(s + SUGGEST_LEN, ...taken.map((p) => (p.s > s ? p.s : Number.POSITIVE_INFINITY)), duration);
    const e = cuts.filter((c) => c > s && c <= room + 1e-6).at(-1) ?? room;
    if (e - s >= PIECE_MIN) return [{ s, e }];
  }
  return [];
}

/**
 * Finds cuts frame by frame from small greyscale frames (the cutter uses
 * 64×36). Feed it each frame's luma (0–255) and time; it returns the time when
 * that frame starts a new shot.
 */
export function cutDetector(fps: number) {
  let prev: ArrayLike<number> | null = null;
  const recent: number[] = [];
  let last = -1;
  return (luma: ArrayLike<number>, t: number): number | null => {
    let cut: number | null = null;
    if (prev) {
      let sum = 0;
      for (let i = 0; i < luma.length; i++) sum += Math.abs(luma[i] - prev[i]);
      const diff = sum / (luma.length * 255);
      const base = recent.length ? [...recent].sort((a, b) => a - b)[recent.length >> 1] : 0;
      if (diff > CUT_MIN && diff > base * CUT_RATIO + 0.02 && t - last > 0.5 / fps) {
        cut = t;
        last = t;
      }
      recent.push(diff);
      if (recent.length > RECENT) recent.shift();
    }
    prev = luma;
    return cut;
  };
}

/** A frame there's nothing to see in, black, white or one flat tone: how far its
 *  greys (0–255) spread around their mean. */
const BLANK_SPREAD = 5;
export function isBlank(luma: ArrayLike<number>): boolean {
  let sum = 0;
  let squares = 0;
  for (let i = 0; i < luma.length; i++) {
    sum += luma[i];
    squares += luma[i] * luma[i];
  }
  const mean = sum / luma.length;
  return squares / luma.length - mean * mean < BLANK_SPREAD * BLANK_SPREAD;
}

/** Collects the stretches with nothing to see from the same small frames: feed
 *  it each frame and its time, in order; `done` gives them, once, at the end. */
export function blankFinder() {
  const found: Piece[] = [];
  let open = false;
  return {
    frame(luma: ArrayLike<number>, t: number) {
      const blank = isBlank(luma);
      if (blank && !open) found.push({ s: t, e: t });
      if (!blank && open) found[found.length - 1].e = t;
      open = blank;
    },
    done(duration: number) {
      if (open) found[found.length - 1].e = duration;
      open = false;
      return found;
    },
  };
}
