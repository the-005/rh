/**
 * pictures.ts — which of a row's pictures the laptop's index downloads, and
 * when (24 Dec). The picture on screen loads by itself; these are the rest of
 * its row, fetched ahead so scrubbing and the slideshow find them there.
 *
 * Asking for all of a row's pictures the moment the cursor touched it meant one
 * sweep down the list downloaded every picture on the site (245, 22.7 MB), and
 * on a 53-picture project the one under the cursor arrived last: all of them
 * shared the connection. So a row is only filled once the cursor has stayed on
 * it, a few pictures at a time, the likeliest next.
 */

/** How long a row is lit before the rest of its pictures are fetched: a cursor passing through never gets there. */
const STAY_MS = 150;
/**
 * How many download at once: several where pictures come quickly, to use the
 * connection; one where a picture would take longer than SLOW_MS by itself, so
 * the next one needed isn't held up by the others.
 */
const AT_ONCE = 4;
const SLOW_MS = 600;
/** How long the slideshow waits for a picture that doesn't come, a connection that hangs, before it moves on without it. */
const GIVE_UP_MS = 20000;

/**
 * The lit row's pictures asked for already. Kept, not just remembered: let go,
 * the browser drops them from memory, and each has to be read back and decoded
 * before it can fade in. A failed one is forgotten, so it's tried again.
 */
const row = new Map<string, HTMLImageElement>();
let queue: string[] = [];
let loading = 0;
let atOnce = AT_ONCE;
/** How long a picture takes by itself lately (ms): half the latest one, half those before, as some files are small. */
let pace: number | null = null;
let staying: number | null = null;
/** The slideshow's next picture, kept so it's still loaded when its turn comes. */
let coming: { src: string; img: HTMLImageElement } | null = null;

/** Files already asked for once this visit: from the cache or on their way, they say nothing about the connection. */
const known = new Set<string>();

/**
 * Times a picture's download, to judge how fast the connection is by itself:
 * it shared it with `others` as it started and as it ended. Call the result
 * when it has arrived. The picture on screen counts too. One asked for before
 * isn't timed: from the cache it would make any connection look quick.
 */
export function timeArrival(src: string): (others?: number) => void {
  if (known.has(src)) return () => {};
  known.add(src);
  const began = performance.now();
  const before = loading;
  return (others = loading) => {
    const alone = (performance.now() - began) / ((before + others) / 2 + 1);
    pace = pace === null ? alone : (pace + alone) / 2;
    atOnce = pace > SLOW_MS ? 1 : AT_ONCE;
  };
}

function next() {
  while (loading < atOnce) {
    const src = queue.shift();
    if (src === undefined) return;
    if (row.has(src)) continue;
    const arrived = timeArrival(src);
    loading += 1;
    const img = new Image();
    row.set(src, img);
    img.fetchPriority = "low";
    const settled = () => {
      loading -= 1;
      // A row just lit still has its wait to run (fetchAhead).
      if (staying === null) next();
    };
    img.onload = () => {
      arrived(loading - 1);
      settled();
    };
    img.onerror = () => {
      row.delete(src);
      settled();
    };
    img.src = src;
  }
}

/** What to fetch ahead from now on, the soonest needed first; replaces what was still waiting. */
export function fetchAhead(srcs: string[], arrived: boolean) {
  queue = srcs;
  if (arrived) {
    // Another row: the last one's pictures go, but for any this one wants too.
    const wanted = new Set(srcs);
    for (const src of row.keys()) if (!wanted.has(src)) row.delete(src);
    if (staying !== null) window.clearTimeout(staying);
    staying = window.setTimeout(() => {
      staying = null;
      next();
    }, STAY_MS);
  } else if (staying === null) next();
}

/** No row is lit: nothing more is fetched. What's on its way still arrives. */
export function stopFetching() {
  queue = [];
  row.clear();
  coming = null;
  if (staying !== null) window.clearTimeout(staying);
  staying = null;
}

/** Have the slideshow's next picture loaded by its turn. */
export function getReady(src: string) {
  if (coming?.src === src) return;
  known.add(src);
  const img = new Image();
  img.src = src;
  coming = { src, img };
}

/**
 * Runs `then` once this picture has arrived, or can't: at once if it already
 * has. The slideshow's next picture gets its turn when there's something to
 * show. Returns how to stop waiting.
 */
export function whenHere(src: string, then: () => void): () => void {
  getReady(src);
  const img = coming?.img;
  if (!img || img.complete) {
    then();
    return () => {};
  }
  const waiting = new AbortController();
  const settled = () => {
    waiting.abort();
    then();
  };
  const givingUp = window.setTimeout(settled, GIVE_UP_MS);
  waiting.signal.addEventListener("abort", () => window.clearTimeout(givingUp));
  img.addEventListener("load", settled, { signal: waiting.signal });
  img.addEventListener("error", settled, { signal: waiting.signal });
  return () => waiting.abort();
}
