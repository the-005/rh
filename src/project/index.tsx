import { gsap } from "gsap";
import { CustomEase } from "gsap/CustomEase";
import { InertiaPlugin } from "gsap/InertiaPlugin";
import * as React from "react";
import { flushSync } from "react-dom";
import type { MediaItem } from "~/src/infinite-canvas/types";
import {
  beginHeroTween,
  clearPendingTransition,
  getHeroScreenRect,
  getLentPicture,
  getPendingTransition,
  hideTransitionSource,
  holdTransition,
  moveHeroTarget,
  releaseTransition,
  returnCanvas,
  setCanvasPaused,
  setHomePicture,
  swapTransitionSource,
} from "./transition-origin";
import { Info } from "./info";
import styles from "./style.module.css";
import { nearestVideo, PHONE, useStripVideos } from "./videos";
import { frameClock } from "~/src/frame-clock";
import { getSettings } from "~/src/settings/store";
import { MEDIA } from "~/src/work/data";

// What the site shows, loaded before the app (src/work/data).
const ALL_MEDIA: MediaItem[] = MEDIA;

// GSAP TRIAL (the owner, 20 Dec: "a version where we use GSAP and a version
// that we have right now, and see which one feels better"). The page's own
// motion runs on GSAP here: the rise, the zoom, all of the strip, the scroll
// and the fling. The plane's flight in and out is the canvas's (scene.tsx),
// already timed by the clock on GSAP's expo.out curve, and stays as it is.
gsap.registerPlugin(CustomEase, InertiaPlugin);
// No 3D transforms: GSAP's default hands a moving element to the compositor
// as its own layer, the flicker the zoom had on PR-01 (src/project/CLAUDE.md).
gsap.config({ force3D: false });
// GSAP runs on the site's frame clock (src/frame-clock.ts), not its own: it
// times itself by Date.now(), whole milliseconds, so at 120Hz its frames
// alternate 8 and 9ms, on top of the ±1ms the frame's own time wanders. The
// clock caps a stall at 50ms, so after one (React's render as the zoom
// starts, a big decode) it carries on instead of leaping ahead.
gsap.ticker.remove(gsap.updateRoot);
{
  const clock = frameClock();
  let seconds = 0;
  const drive = (now: number) => {
    seconds += clock.next(now) / 1000;
    gsap.updateRoot(seconds);
    requestAnimationFrame(drive);
  };
  requestAnimationFrame(drive);
}
// The page's own curves, exactly: every row move's, the rise's, and CSS's "ease".
CustomEase.create("row", "0.42,0,0.58,1");
CustomEase.create("entry", "0.22,1,0.36,1");
CustomEase.create("css", "0.25,0.1,0.25,1");
/** Wheel, trackpad and arrow keys: each input retargets one tween to the new
 *  place, as GSAP's quickTo does, so it eases out over this long (the old
 *  glide covered 10% of the way per 60fps frame and never quite arrived). */
const GLIDE_S = 0.8;
const GLIDE_EASE = "power3.out";
/** A drag let go while moving carries on with GSAP's Inertia, which slows it
 *  on a power3.out curve over speed ÷ resistance seconds, within these. */
const FLING_RESISTANCE = 1000;
const FLING_MIN_S = 0.35;
const FLING_MAX_S = 1.6;

const MARGIN = 32;
const GAP = 4;
/** The arrival row is never thicker than this fraction of the window across
 *  it (its height; a column's width) (small projects). */
const MAX_ROW_HEIGHT_FRAC = 0.5;
/** After arrival the whole row scales up to fill this fraction of the window
 *  across it (its height; a column's width) and becomes a strip you scroll through. */
const STRIP_HEIGHT_FRAC = 1;
const FLIGHT_MS = 1000;
/** Supporting images rise this far into their slots after the hero lands. */
const RISE_PX = 32;
const RISE_MS = 700;
/** When each of the m rising images starts, in ms after the plane lands: the
 *  wave's gap and cap (RISE_GAP_MS, RISE_WAVE_MAX_MS) live in `src/settings`,
 *  where the settings panel can change them, and are read as each page opens. */
const riseDelays = (m: number) => {
  const { riseGapMs, riseWaveMaxMs } = getSettings();
  const gap = m > 1 && (m - 1) * riseGapMs > riseWaveMaxMs ? riseWaveMaxMs / (m - 1) : riseGapMs;
  return Array.from({ length: m }, (_, j) => j * gap);
};

/** The zoom into the strip keeps the curve every row move has used. */
const ZOOM_MS = 600;
/** Longest the exit waits for the canvas plane to draw the closing image. */
const SWAP_TIMEOUT_MS = 1200;
/** How far into the flight home the rest of the canvas starts fading back in.
 *  It used to wait for the landing, leaving the image alone on white for most
 *  of the flight (it has shrunk by ~150ms). */
const CANVAS_RETURN_MS = 300;
/**
 * Scrolling is free and continuous. Wheel and trackpad (either axis), drags and
 * arrow keys move a target, and the strip eases toward it (GLIDE_S): a mouse
 * wheel's steps become a glide, a trackpad keeps its own momentum.
 */
/** A drag held still this long before letting go doesn't fling. */
const FLING_STALE_MS = 80;
/** Within this of either end, the strip counts as at that end. */
const END_SLOP_PX = 1;
/** Arrow keys move the strip by this share of the window along it. */
const KEY_STEP_FRAC = 0.5;
/** Beat between the arrival settling and the zoom. */
const FUSE_PAUSE_MS = 260;
/** Images that get taller than this share of the strip during the zoom are
 *  decoded before it (6–8 per project; the rest decode small, as shown). */
const PREDECODE_ABOVE = 0.25;
/** Opened from the gallery, the page starts with the clicked image alone and the
 *  rest join it this many a frame, unseen, while the plane flies. All at once
 *  they held up the flight's first frames: PR-01's 53 took a phone 25ms to put
 *  in place, and starting 53 downloads together makes the browser miss the next
 *  frame on any computer. */
const JOIN_PER_FRAME = 4;
/** They start this long after the page opens: the flight's first frames are its
 *  fastest, and the busiest already. */
const JOIN_AFTER_MS = 120;
/** Longest side of the copy the page starts each image on (`midUrl`,
 *  scripts/prepare-work.ts). It was the 1000px canvas copy until 2 Nov. */
const START_COPY_PX = 1500;
/** …and of the gallery's copy (`canvasUrl`). */
const CANVAS_COPY_PX = 1000;
/** Full-size upgrades after the zoom run this many at a time… */
const UPGRADE_CONCURRENCY = 2;
/** …for the images around the one you're on, this many ahead and behind. */
const UPGRADE_AHEAD = 10;
const UPGRADE_BEHIND = 4;
/** Longest the zoom waits for those decodes. */
const DECODE_WAIT_MS = 1000;
/** On a direct link the page stays blank until the row's images have loaded,
 *  but no longer than this; any still missing appear as they arrive. */
const ROW_LOAD_MAX_MS = 8000;
/**
 * Holding the strip, or pinching it, zooms out to all of it, as it arrived,
 * with a mask over the part that was on screen; moving moves the mask, and
 * letting go zooms back in wherever it is. One move from start to finish (the
 * owner, 8 Nov: "reveal the strip again and where I am on the strip (a mask
 * over it) and I can drag and drop where I want to move to", "one consistent
 * move to zoom out and move and release").
 */
/** A press held still this long opens it (the owner said "a couple seconds";
 *  half a second is the usual long press). */
const HOLD_MS = 500;
/** A press that moves further than this first is a drag, not a hold. */
const HOLD_SLOP_PX = 8;
/** Two fingers pinching in to this share of their first distance open it too. */
const PINCH_IN = 0.8;
/** The zoom out to all of the strip, and back in; the curve every row move uses. */
const OVERVIEW_MS = 450;
/** The mask stands this far out from the row across it, at all of the strip. */
const MASK_PAD_PX = 6;

/**
 * arrive  — flat row, manifest rotated so the clicked image leads (part 1).
 * strip   — the whole row scaled up to STRIP_HEIGHT_FRAC, the clicked image at
 *           the left edge, scrolled sideways (part 2).
 * In a window taller than it's wide, all of it turns on its side: a column,
 * the clicked image at the top, scrolled down.
 * leaving — the image you're on flies home as a canvas plane, and the strip
 *           shrinks with it.
 */
type Phase = "arrive" | "strip" | "leaving";

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function ProjectPage({ id, onClose }: { id: string; onClose: () => void }) {
  // What was clicked, kept from the first render; cleared from the module-level
  // store once the page is up.
  const transitionRef = React.useRef(getPendingTransition());
  // The video that was clicked, as it plays in the gallery.
  const lentRef = React.useRef(getLentPicture());
  React.useEffect(clearPendingTransition, []);
  // Opened from the canvas, a plane flies in; opened by its link, nothing does.
  const flew = Boolean(transitionRef.current?.sourceKey);

  // Rotate the project's images so the clicked one is always first (leftmost).
  // The strip keeps this order and doesn't loop.
  const filtered = ALL_MEDIA.filter((item) => item.project === id);
  const start = transitionRef.current?.startIndex ?? 0;
  const images = start > 0 ? [...filtered.slice(start), ...filtered.slice(0, start)] : filtered;

  const [viewport, setViewport] = React.useState({ w: window.innerWidth, h: window.innerHeight });
  React.useEffect(() => {
    const onResize = () => setViewport({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const [phase, setPhase] = React.useState<Phase>("arrive");
  // True once the zoom has run. Until then the slots sit in the arrival row as
  // far as React is concerned; the zoom moves them from script.
  const [settled, setSettled] = React.useState(false);
  // Nothing is clickable while a move runs — the canvas half of this already
  // lives in transition-origin; this is the DOM half.
  const [busy, setBusy] = React.useState(true);
  // The image you're on: it drives the counter and is the one that goes home.
  const [current, setCurrent] = React.useState(0);
  const [dragging, setDragging] = React.useState(false);
  // All of the strip is showing (held or pinched), with the mask on it.
  const [overview, setOverview] = React.useState(false);
  // The project's details are open over the strip (./info).
  const [infoOpen, setInfoOpen] = React.useState(false);
  // Images that started as their canvas copy and have since been swapped for
  // the full-size file.
  const [upgraded, setUpgraded] = React.useState<ReadonlySet<number>>(() => new Set());
  // How many of the images are on the page (JOIN_PER_FRAME). A direct link has
  // no flight to keep clear, and waits for them all.
  const [joined, setJoined] = React.useState(flew ? 1 : images.length);
  // The wave is under way, which the zoom counts from: from the canvas once the
  // plane has handed over to the page (which waits for the clicked image's
  // file: 0.7s late on a phone over 4G), on a direct link once the row's images
  // have loaded.
  const [arriving, setArriving] = React.useState(false);
  // The zoom has begun: images whose files arrive after it fade in where they
  // are instead of rising.
  const zoomStartedRef = React.useRef(false);

  const timersRef = React.useRef<number[]>([]);
  const after = (ms: number, fn: () => void) => {
    timersRef.current.push(window.setTimeout(fn, ms));
  };
  const rafRef = React.useRef(0);
  // Closing has begun, whichever way: it happens once. Escape pressed twice
  // went home twice, a step in the browser's history that led nowhere, and
  // pressed in the flight home it cut that short, so the image jumped.
  const closingRef = React.useRef(false);
  const fadeRef = React.useRef<gsap.core.Tween | null>(null);
  // Closing, with the plane still waiting for the picture it takes home.
  const waitingRef = React.useRef(false);
  // The page's image has taken over from the plane: from here a close fades.
  const handedRef = React.useRef(false);
  // GSAP moves `pos` (a glide or a fling); `target` is where wheel and keys add to.
  const scrollRef = React.useRef({ pos: 0, target: 0, flinging: false });
  const dragRef = React.useRef<{ id: number; x: number; from: number; lastX: number; lastT: number; v: number } | null>(null);
  React.useEffect(
    () => () => {
      for (const t of timersRef.current) clearTimeout(t);
      timersRef.current = [];
      cancelAnimationFrame(rafRef.current);
      gsap.killTweensOf([scrollRef.current, ovRef.current]);
      // Left while it fades out (Back): its end would go home from the page
      // Back went to.
      fadeRef.current?.kill();
      if (holdRef.current) clearTimeout(holdRef.current.timer);
    },
    []
  );

  // A window taller than it's wide gets the strip on its side (the owner,
  // 7 Nov, for phones): a column that arrives centred, zooms to the window's
  // full width with the clicked image at the top, and scrolls down. Everything
  // below is worked out along the strip (x in a row, y in a column) and across
  // it, so the row and the column are the same strip.
  const vertical = viewport.h > viewport.w;
  const mainLen = vertical ? viewport.h : viewport.w;
  const crossLen = vertical ? viewport.w : viewport.h;

  // One row (or column), all images equally thick, scaled down until it fits the window
  const count = images.length;
  // Each image's length along the strip for each unit of its thickness.
  const along = images.map((img) => (vertical ? img.height / img.width : img.width / img.height));
  const sumAlong = along.reduce((sum, a) => sum + a, 0);
  const availMain = mainLen - MARGIN * 2 - GAP * (count - 1);
  const rowSize = Math.min(crossLen * MAX_ROW_HEIGHT_FRAC, availMain / Math.max(sumAlong, 0.0001));
  const stripSize = crossLen * STRIP_HEIGHT_FRAC;

  // The strip is laid out at its final size from the start, as on
  // wakawaka.world's intro: at arrival each image is shrunk into the row by its
  // own transform, and the zoom only takes that away. Nothing is blown up from a
  // small layout (which the browser draws soft, then redraws as it grows, and
  // re-lays out at the end, the flicker and snap the owner saw). The gaps stay
  // GAP throughout, since each image moves and scales on its own.
  const inStrip = phase !== "arrive";
  const shrink = rowSize / stripSize;
  const lengths = along.map((a) => a * stripSize);
  // Where each image starts along the strip (starts) and in the arrival row (rowStarts).
  const starts: number[] = [];
  const rowStarts: number[] = [];
  for (let k = 0, at = 0, rowAt = MARGIN; k < count; k++) {
    starts.push(at);
    rowStarts.push(rowAt);
    at += lengths[k] + GAP;
    rowAt += along[k] * rowSize + GAP;
  }
  const stripLen = count ? starts[count - 1] + lengths[count - 1] : 0;
  // The strip ends when its last image reaches the far edge.
  const maxScroll = inStrip ? Math.max(0, stripLen - mainLen) : 0;
  // A position along the strip as a transform.
  const along2d = (at: number) => (vertical ? `translate(0, ${at}px)` : `translate(${at}px, 0)`);

  // How big each image gets on screen during the zoom, as a share of the
  // strip's thickness: full size if it ends on screen, otherwise its size as it
  // leaves the window.
  const peaks = starts.map((at, k) => {
    const e = at < mainLen ? 1 : Math.min(1, (mainLen - rowStarts[k]) / (at - rowStarts[k]));
    return shrink + (1 - shrink) * e;
  });
  // Left to the zoom, the browser decodes the big ones mid-zoom, larger each
  // time as they grow (33 decodes on PR-01), which on a first visit cost frames;
  // a second visit was smooth because they were cached. So the ones that get
  // big are decoded before the zoom instead.
  const growsLarge = peaks.map((p) => p > PREDECODE_ABOVE);
  // Only the images that get bigger across the strip in the zoom than their
  // 1500px copy can show sharply (on this screen, at this pixel density) start
  // at full size: 2–4 per project on a laptop. The rest start as the copy and
  // are upgraded after the zoom, and only if the strip shows them bigger than
  // the copy at rest. Opening PR-01 went from about 31MB of downloads to about
  // 5MB. A phone held upright shows each image about 1170 pixels across, which
  // the copy covers: it never loads the 3000px files (45MB each once decoded),
  // which the full-height strip made it load and redraw through the zoom.
  const dpr = window.devicePixelRatio || 1;
  const copyAcross = images.map(
    (img) => (vertical ? img.width : img.height) * Math.min(1, START_COPY_PX / Math.max(img.width, img.height))
  );
  const startsFull = images.map((_, k) => peaks[k] * stripSize * dpr > copyAcross[k]);
  const needsFull = images.map((_, k) => stripSize * dpr > copyAcross[k]);
  // Where that copy is all the strip ever needs (a phone), the images that stay
  // small through the zoom start as the gallery's 1000px one instead, as sharp
  // at that size and often there already, and get the 1500px one as the others
  // get theirs (26 Dec). On its own link the page waits for the whole row: on a
  // phone that was 7.9MB for PR-01.
  const startsSmall = images.map(
    (img, k) => !needsFull[k] && peaks[k] * stripSize * dpr <= (copyAcross[k] * CANVAS_COPY_PX) / Math.min(START_COPY_PX, Math.max(img.width, img.height))
  );
  const fileOf = (k: number, upgraded: boolean) => {
    const { url, midUrl, canvasUrl } = images[k];
    if (startsFull[k] || (upgraded && needsFull[k])) return `/${url}`;
    return `/${startsSmall[k] && !upgraded ? canvasUrl : midUrl}`;
  };

  // The image you clicked is 01, the strip's own order.
  const digits = Math.max(2, String(count).length);
  const counter = `${String(current + 1).padStart(digits, "0")} / ${String(count).padStart(digits, "0")}`;

  React.useEffect(() => {
    if (joined >= count) return;
    let id = 0;
    const next = () => {
      id = requestAnimationFrame(() => {
        if (!closingRef.current) setJoined((n) => Math.min(count, n + JOIN_PER_FRAME));
      });
    };
    const timer = window.setTimeout(next, joined === 1 ? JOIN_AFTER_MS : 0);
    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(id);
    };
  }, [joined, count]);

  const overlayRef = React.useRef<HTMLDivElement>(null);
  const heroImgRef = React.useRef<HTMLImageElement>(null);
  const rowRef = React.useRef<HTMLDivElement>(null);

  // ---- scrolling ------------------------------------------------------------

  // The scroll loop runs outside React, so it reads the layout from here.
  const layoutRef = React.useRef({ starts, lengths, maxScroll, mainLen, vertical, rowStarts, shrink, stripSize, crossLen });
  const currentRef = React.useRef(0);
  React.useLayoutEffect(() => {
    layoutRef.current = { starts, lengths, maxScroll, mainLen, vertical, rowStarts, shrink, stripSize, crossLen };
  });

  /** The image taking up most of the screen; when two are about even, the one
   *  over the centre. At either end of the strip, its end image, whatever else
   *  is showing: close before scrolling and you leave with the image you
   *  clicked; scroll all the way and you leave with the last. */
  const imageAt = (pos: number) => {
    const L = layoutRef.current;
    if (pos <= END_SLOP_PX) return 0;
    if (L.maxScroll > 0 && pos >= L.maxScroll - END_SLOP_PX) return L.starts.length - 1;
    const centre = pos + L.mainLen / 2;
    let best = 0;
    let bestW = -1;
    for (let k = 0; k < L.starts.length; k++) {
      const shown = Math.min(L.starts[k] + L.lengths[k], pos + L.mainLen) - Math.max(L.starts[k], pos);
      const overCentre = L.starts[k] <= centre && centre <= L.starts[k] + L.lengths[k];
      if (shown > bestW + 1 || (shown > bestW - 1 && overCentre)) {
        best = k;
        bestW = shown;
      }
    }
    return best;
  };

  // On a phone the video that plays (videos.tsx), where it's over the middle of
  // the screen, is the one you're on: it's what goes home on closing.
  const nearRef = React.useRef<number | null>(null);
  const [nearest, setNearest] = React.useState<number | null>(null);
  const overMiddle = (pos: number) => {
    const k = PHONE ? nearRef.current : null;
    const L = layoutRef.current;
    // Not at either end, where it's the end image, whatever else is showing (imageAt).
    if (k === null || pos <= END_SLOP_PX || pos >= L.maxScroll - END_SLOP_PX) return null;
    const middle = pos + L.mainLen / 2;
    return L.starts[k] <= middle && middle <= L.starts[k] + L.lengths[k] ? k : null;
  };

  const applyScroll = (at: number, arrived = false) => {
    // Never past the last image: a window made smaller shortens the strip under
    // a glide or a fling that's still on its way to the old end.
    const pos = Math.min(at, layoutRef.current.maxScroll);
    scrollRef.current.pos = pos;
    if (rowRef.current)
      rowRef.current.style.transform = layoutRef.current.vertical
        ? `translate3d(0, ${-pos}px, 0)`
        : `translate3d(${-pos}px, 0, 0)`;
    if (PHONE) {
      const near = nearestVideo(images, layoutRef.current, pos, nearRef.current);
      if (near !== nearRef.current) {
        nearRef.current = near;
        setNearest(near);
      }
    }
    const k = videos.heldAt(pos) ?? overMiddle(pos) ?? imageAt(pos);
    if (k !== currentRef.current) {
      currentRef.current = k;
      setCurrent(k);
    }
    videos.scrolled(pos, arrived);
  };

  // One tween at a time moves the strip: each input replaces it with one from
  // where the strip is to the new target (GSAP's quickTo), so it eases out
  // from wherever it was.
  const scrollTo = (target: number) => {
    const s = scrollRef.current;
    // Wheel or keys during a fling add to where it is, not where it was headed.
    if (s.flinging) s.target = s.pos;
    s.flinging = false;
    s.target = clamp(target, 0, layoutRef.current.maxScroll);
    gsap.to(s, {
      pos: s.target,
      duration: GLIDE_S,
      ease: GLIDE_EASE,
      overwrite: true,
      onUpdate: () => applyScroll(s.pos),
      onComplete: () => applyScroll(s.pos, true),
    });
  };

  // A drag let go while moving (px per ms along the strip) carries on with Inertia.
  const fling = (v: number) => {
    const s = scrollRef.current;
    if (!v) {
      s.target = s.pos;
      applyScroll(s.pos, true);
      return;
    }
    s.flinging = true;
    gsap.to(s, {
      inertia: {
        pos: { velocity: v * 1000, min: 0, max: layoutRef.current.maxScroll },
        resistance: FLING_RESISTANCE,
        duration: { min: FLING_MIN_S, max: FLING_MAX_S },
      },
      overwrite: true,
      onUpdate: () => applyScroll(s.pos),
      onComplete: () => {
        s.flinging = false;
        applyScroll(s.pos, true);
        s.target = s.pos;
      },
    });
  };

  const stopScroll = () => {
    const s = scrollRef.current;
    gsap.killTweensOf(s);
    s.flinging = false;
    s.target = s.pos;
  };

  // Videos in the strip (./videos): a click centres one, scrolling plays the
  // one in view.
  const videos = useStripVideos({
    items: images,
    current,
    nearest,
    active: phase === "strip" && !busy && !overview,
    centre: (k) => {
      const L = layoutRef.current;
      const target = clamp(L.starts[k] + L.lengths[k] / 2 - L.mainLen / 2, 0, L.maxScroll);
      scrollTo(target);
      return target;
    },
  });
  // Where a press began, to tell a click on a video from a drag.
  const pressRef = React.useRef<{ k: number; x: number; y: number } | null>(null);

  // ---- all of the strip (held or pinched) ------------------------------------

  const maskRef = React.useRef<HTMLDivElement>(null);
  // The fingers (or the mouse) on the page, for pinches and the overview.
  const pointersRef = React.useRef(new Map<number, { x: number; y: number }>());
  const holdRef = React.useRef<{ id: number; x: number; y: number; timer: number } | null>(null);
  const pinchRef = React.useRef<{ d0: number } | null>(null);
  // e: 1 is the strip as it scrolls, 0 all of it as it arrived. S: where the
  // strip is scrolled to (the mask's part of it), S0 where it was when it
  // opened. M: the mask's start in the arrival row. anchor: where the hand was
  // along the strip, so the mask moves as far as the hand does.
  const ovRef = React.useRef({ on: false, closing: false, e: 1, S: 0, S0: 0, M: 0, anchor: 0, moving: false, opening: false });

  // Where a point along the strip sits in the arrival row: images shrink into
  // it, and the gaps between them stay GAP. stripAt is the way back.
  const rowAt = (x: number) => {
    const L = layoutRef.current;
    const n = L.starts.length;
    if (x <= 0) return L.rowStarts[0] + x * L.shrink;
    for (let k = 0; k < n; k++) {
      if (x > L.starts[k] + L.lengths[k]) continue;
      return x >= L.starts[k] ? L.rowStarts[k] + (x - L.starts[k]) * L.shrink : L.rowStarts[k] - (L.starts[k] - x);
    }
    return L.rowStarts[n - 1] + (x - L.starts[n - 1]) * L.shrink;
  };
  const stripAt = (r: number) => {
    const L = layoutRef.current;
    const n = L.starts.length;
    if (r <= L.rowStarts[0]) return (r - L.rowStarts[0]) / L.shrink;
    for (let k = 0; k < n; k++) {
      if (r > L.rowStarts[k] + L.lengths[k] * L.shrink) continue;
      return r >= L.rowStarts[k] ? L.starts[k] + (r - L.rowStarts[k]) / L.shrink : L.starts[k] - (L.rowStarts[k] - r);
    }
    return L.starts[n - 1] + (r - L.rowStarts[n - 1]) / L.shrink;
  };

  // The strip at e between scrolling (1) and all of it (0), scrolled to S, as
  // the arrival's zoom places it, with the mask over the part that's on screen
  // at e = 1: the whole window then, nothing to see, and as it zooms out the
  // window closes onto that part of the row while the rest dims.
  const pose = (e: number, S: number) => {
    const L = layoutRef.current;
    const at = (v: number) => (L.vertical ? `translate(0, ${v}px)` : `translate(${v}px, 0)`);
    const scale = L.shrink + (1 - L.shrink) * e;
    const slots = Array.from(rowRef.current?.children ?? []) as HTMLElement[];
    slots.forEach((el, k) => {
      el.style.transform = `${at(L.rowStarts[k] + (L.starts[k] - L.rowStarts[k]) * e)} scale(${scale})`;
    });
    if (rowRef.current)
      rowRef.current.style.transform = L.vertical ? `translate3d(0, ${-S * e}px, 0)` : `translate3d(${-S * e}px, 0, 0)`;
    const mask = maskRef.current;
    if (!mask) return;
    const from = rowAt(S) * (1 - e);
    const to = rowAt(S + L.mainLen) * (1 - e) + L.mainLen * e;
    const thick = L.stripSize * scale + 2 * MASK_PAD_PX * (1 - e);
    const across = (L.crossLen - thick) / 2;
    mask.style.left = `${L.vertical ? across : from}px`;
    mask.style.top = `${L.vertical ? from : across}px`;
    mask.style.width = `${L.vertical ? thick : to - from}px`;
    mask.style.height = `${L.vertical ? to - from : thick}px`;
    mask.style.opacity = String(1 - e);
  };

  // Runs e to `to` on the curve every row move uses, from wherever it is.
  const zoomOverview = (to: number, done?: () => void) => {
    const o = ovRef.current;
    o.moving = true;
    gsap.to(o, {
      e: to,
      duration: (OVERVIEW_MS / 1000) * Math.abs(to - o.e),
      ease: "row",
      overwrite: true,
      onUpdate: () => pose(o.e, o.S),
      onComplete: () => {
        o.moving = false;
        pose(o.e, o.S);
        done?.();
      },
    });
  };

  // Along the strip, where the hand is: one finger or the mouse, or the middle of two.
  const handAlong = () => {
    const ps = [...pointersRef.current.values()];
    if (!ps.length) return ovRef.current.anchor;
    return ps.reduce((sum, p) => sum + (layoutRef.current.vertical ? p.y : p.x), 0) / ps.length;
  };
  const pinchSpan = () => {
    const [a, b] = [...pointersRef.current.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };
  const clearHold = () => {
    if (holdRef.current) clearTimeout(holdRef.current.timer);
    holdRef.current = null;
  };

  const openOverview = () => {
    const o = ovRef.current;
    if (o.on || phase !== "strip" || busy) return;
    clearHold();
    pinchRef.current = null;
    stopScroll();
    dragRef.current = null;
    pressRef.current = null;
    const S = scrollRef.current.pos;
    Object.assign(o, { on: true, closing: false, e: 1, S, S0: S, M: rowAt(S), anchor: handAlong(), opening: true });
    // Two fingers' moves come one after the other: opened on the first one's, the
    // other's moved the mask, on a long project by more than an image.
    requestAnimationFrame(() => {
      o.anchor = handAlong();
      o.opening = false;
    });
    setOverview(true);
    setDragging(true);
    zoomOverview(0);
  };

  // The mask goes as far along the row as the hand does, and the counter follows it.
  const moveOverview = () => {
    const o = ovRef.current;
    if (!o.on || o.closing || o.opening) return;
    const L = layoutRef.current;
    const at = handAlong();
    o.M = clamp(o.M + (at - o.anchor), rowAt(0), rowAt(L.maxScroll));
    o.anchor = at;
    o.S = clamp(stripAt(o.M), 0, L.maxScroll);
    if (!o.moving) pose(o.e, o.S);
    const k = imageAt(o.S);
    if (k !== currentRef.current) {
      currentRef.current = k;
      setCurrent(k);
    }
  };

  // Letting go zooms back in to the mask's part of the strip (or, on Escape,
  // to where it was), and hands the slots back as React has them.
  const closeOverview = (back = false) => {
    const o = ovRef.current;
    if (!o.on || o.closing) return;
    o.closing = true;
    if (back) o.S = o.S0;
    const finish = () => {
      const L = layoutRef.current;
      const at = (v: number) => (L.vertical ? `translate(0, ${v}px)` : `translate(${v}px, 0)`);
      const slots = Array.from(rowRef.current?.children ?? []) as HTMLElement[];
      slots.forEach((el, k) => {
        el.style.transform = `${at(L.starts[k])} scale(1)`;
      });
      if (maskRef.current) maskRef.current.style.opacity = "0";
      Object.assign(o, { on: false, closing: false, e: 1 });
      scrollRef.current.target = o.S;
      applyScroll(o.S, true);
      setOverview(false);
      setDragging(false);
    };
    zoomOverview(1, finish);
  };

  // A resize can shorten the strip; keep the scroll inside it. Turning the
  // screen mid-strip lays it out the other way round: it carries on from the
  // image you were on, centred in the window, so it stays the current one
  // (at the start of a wide window the next image would count as current).
  const middleOf = (k: number) => clamp((starts[k] ?? 0) + (lengths[k] ?? 0) / 2 - mainLen / 2, 0, maxScroll);
  const wasVertical = React.useRef(vertical);
  React.useEffect(() => {
    const turned = wasVertical.current !== vertical;
    wasVertical.current = vertical;
    if (phase !== "strip") return;
    // Turned or resized while showing all of it: back to the strip where it was.
    const o = ovRef.current;
    if (o.on) {
      gsap.killTweensOf(o);
      o.moving = false;
      o.S = Math.min(o.S0, maxScroll);
      for (const [k, el] of (Array.from(rowRef.current?.children ?? []) as HTMLElement[]).entries())
        el.style.transform = `${along2d(starts[k])} scale(1)`;
      if (maskRef.current) maskRef.current.style.opacity = "0";
      Object.assign(o, { on: false, closing: false, e: 1 });
      pointersRef.current.clear();
      setOverview(false);
      setDragging(false);
    }
    const s = scrollRef.current;
    if (turned) {
      stopScroll();
      const k = currentRef.current;
      const at = middleOf(k);
      s.target = at;
      videos.moved(at);
      applyScroll(at);
      return;
    }
    // A video fitted to the screen stays in the middle of it.
    if (videos.fitted !== null) {
      stopScroll();
      const at = middleOf(videos.fitted);
      s.target = at;
      videos.moved(at);
      applyScroll(at);
      return;
    }
    s.target = Math.min(s.target, maxScroll);
    applyScroll(Math.min(s.pos, maxScroll));
  }, [maxScroll, phase, vertical]);

  // Images that rise into the row wait below it, hidden. In a column (a phone
  // held upright) they wait in place and only fade in, top to bottom (the
  // owner, 8 Nov: "get rid of the slide in effect"; they slid in from the left,
  // the row's rise turned with it). The slots are shrunk into the row, so the
  // rise is in their own units.
  const holdBelow = (els: HTMLElement[]) => {
    for (const el of els) {
      el.style.opacity = "0";
      if (!vertical) el.style.transform = `translateY(${RISE_PX / shrink}px)`;
    }
  };

  // Each image as it joins the page: held for the wave, and those that get big
  // in the zoom start decoding at full size (they have seconds for it). Only
  // those: decoding every image at full size up front (about 1GB for PR-01's
  // 53) crowded out the ones that matter; for the rest, see the zoom's below.
  const readiedRef = React.useRef(0);
  React.useLayoutEffect(() => {
    const els = Array.from(rowRef.current?.querySelectorAll<HTMLImageElement>("img[data-pos]") ?? []);
    const fresh = els.slice(readiedRef.current);
    // The clicked image isn't held: the plane is on its way to it.
    if (flew) holdBelow(readiedRef.current ? fresh : fresh.slice(1));
    readiedRef.current = els.length;
    for (const el of fresh) if (growsLarge[Number(el.dataset.pos)]) el.decode().catch(() => {});
  }, [joined]);

  // Entry: the WebGL plane itself flies to the hero slot (measured below) while
  // the other slots stagger-fade in. The DOM hero image is revealed only after
  // the plane is pinned at rest exactly on the slot — an invisible handoff.
  React.useLayoutEffect(() => {
    const overlay = overlayRef.current;
    const t = transitionRef.current;
    const hero = heroImgRef.current;

    if (!overlay) return;

    const closeBtn = overlay.querySelector<HTMLElement>(`.${styles.close}`);
    // The × waits for the wave too, and can't be clicked before it shows.
    if (closeBtn) {
      closeBtn.style.opacity = "0";
      closeBtn.style.pointerEvents = "none";
    }
    // Each rises from below into its slot, in a wave left to right (in a
    // column it fades in, top to bottom), but never before its file has
    // arrived and decoded: one still loading rose in empty and popped in after
    // (8 of 23 on a phone over 4G, 7 Nov). A late one rises as soon as it's
    // ready; one ready only once the zoom has begun fades in where it is. Each
    // hands its styles back to the stylesheet once it's done (clearProps).
    let stopped = false;
    const riseIn = (els: HTMLElement[]) => {
      const delays = riseDelays(els.length);
      const t0 = performance.now();
      els.forEach((el, j) => {
        const go = () => {
          if (stopped) return;
          const late = zoomStartedRef.current;
          const wait = late ? 0 : Math.max(0, delays[j] - (performance.now() - t0)) / 1000;
          if (late) {
            gsap.to(el, { opacity: 1, y: 0, duration: 0.3, ease: "css", clearProps: "opacity,transform" });
            return;
          }
          gsap.to(el, { opacity: 1, duration: 0.45, ease: "css", delay: wait });
          gsap.to(el, { y: 0, duration: RISE_MS / 1000, ease: "entry", delay: wait, clearProps: "opacity,transform" });
        };
        const img = el as HTMLImageElement;
        if (img.complete && img.naturalWidth > 0) go();
        else img.decode().then(go, go);
      });
      if (closeBtn) closeBtn.style.pointerEvents = "";
      if (closeBtn) gsap.to(closeBtn, { opacity: 1, duration: 0.4, ease: "css", delay: 0.3, clearProps: "opacity" });
    };
    const all = () => Array.from(overlay.querySelectorAll<HTMLImageElement>("img[data-pos]"));
    // Undo every inline style a run set, so a re-run starts clean. By hand:
    // GSAP's clearProps reads each image's computed style first, 6ms on a phone
    // in the very frame the closing image lands, for images on their way out.
    const restore = () => {
      stopped = true;
      const els: HTMLElement[] = closeBtn ? [...all(), closeBtn] : all();
      gsap.killTweensOf(els);
      for (const el of els) {
        el.style.opacity = "";
        el.style.transform = "";
        el.style.pointerEvents = "";
      }
    };

    if (t?.sourceKey && hero) {
      const sourceKey = t.sourceKey;
      let canceled = false;
      // StrictMode runs this effect twice with a releaseTransition in between —
      // re-assert the hold, and only ever restore styles to "" (the class value)
      // so the second run can't capture the first run's frozen "0".
      holdTransition();
      overlay.style.background = "transparent";
      hero.style.opacity = "0";

      // Only after the hero has landed do the supporting images rise in. They've
      // all joined the page long before, unless frames stopped (another tab).
      const riseRest = () => {
        flushSync(() => setJoined(count));
        riseIn(all().filter((el) => el !== hero));
      };

      videos.arrive(lentRef.current);
      const reveal = () => {
        requestAnimationFrame(() => {
          if (canceled || closingRef.current) return;
          videos.landed();
          hero.style.transition = "none";
          hero.style.opacity = "";
          // Two frames of overlap before dropping the plane: the DOM image must
          // have actually painted (DOM compositing and the WebGL loop aren't
          // perfectly in phase), or the handoff flashes white.
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              if (canceled || closingRef.current) return;
              handedRef.current = true;
              hideTransitionSource(sourceKey);
              overlay.style.background = "";
              hero.style.transition = "";
              riseRest();
              setArriving(true);
              // The page covers the canvas from here until the exit.
              setCanvasPaused(true);
            });
          });
        });
      };

      const heroRect = hero.getBoundingClientRect();
      beginHeroTween(
        sourceKey,
        { x: heroRect.x, y: heroRect.y, width: heroRect.width, height: heroRect.height },
        FLIGHT_MS,
        () => {
          // Always decode() — `complete` means the bytes arrived, not that the
          // bitmap is rasterizable; revealing an undecoded image paints nothing
          // for a few frames (the white flicker). Resolves instantly if warm.
          hero.decode().then(reveal, reveal);
        }
      );

      // If the plane never arrives (edge: it unmounted), force the end state.
      const failSafe = setTimeout(() => {
        if (closingRef.current) return;
        videos.landed();
        hero.style.transition = "";
        hero.style.opacity = "";
        handedRef.current = true;
        hideTransitionSource(sourceKey);
        overlay.style.background = "";
        riseRest();
        setArriving(true);
        setCanvasPaused(true);
      }, FLIGHT_MS + 800);

      return () => {
        canceled = true;
        videos.dropCarry();
        handedRef.current = false;
        clearTimeout(failSafe);
        setCanvasPaused(false);
        overlay.style.background = "";
        hero.style.transition = "";
        hero.style.opacity = "";
        restore();
      };
    }

    // Direct link (nothing flies in): the page is white from its first frame
    // and stays empty until every image in the row has loaded. Then the whole
    // row rises in, the first image leading, and the zoom follows as usual.
    // It used to fade in from transparent over the canvas, which showed black
    // before the canvas had drawn.
    const imgs = all();
    let canceled = false;
    holdBelow(imgs);
    // The canvas never shows, so it doesn't run until the exit.
    setCanvasPaused(true);
    const loaded = (el: HTMLImageElement) =>
      el.complete
        ? Promise.resolve()
        : new Promise<void>((resolve) => {
            el.addEventListener("load", () => resolve(), { once: true });
            el.addEventListener("error", () => resolve(), { once: true });
          });
    Promise.race([Promise.all(imgs.map(loaded)), new Promise((resolve) => setTimeout(resolve, ROW_LOAD_MAX_MS))]).then(() => {
      if (canceled) return;
      riseIn(imgs);
      setArriving(true);
    });
    return () => {
      canceled = true;
      setCanvasPaused(false);
      restore();
    };
  }, []);

  // The window resized, or the phone turned, while the plane flies in: its
  // place in the row has moved, and it lands there.
  React.useLayoutEffect(() => {
    const hero = heroImgRef.current;
    if (!flew || arriving || !hero) return;
    const r = hero.getBoundingClientRect();
    moveHeroTarget({ x: r.x, y: r.y, width: r.width, height: r.height });
  }, [viewport]);

  // Part 2, once the arrival has settled: the whole row zooms into the strip,
  // the image you clicked ending at the left edge.
  React.useEffect(() => {
    if (!arriving) return;
    // Counted from when the wave starts: from the canvas, the others' wave (it
    // used to count from the click, assuming the handover came at the flight's
    // end; on a phone over 4G it came 0.7s later and the zoom began while the
    // last images were still rising); on a direct link, the whole row's.
    const settleAt = (riseDelays(flew ? images.length - 1 : images.length).at(-1) ?? 0) + RISE_MS + FUSE_PAUSE_MS;
    let canceled = false;
    // Run from script rather than as a CSS transition. A transition hands each
    // image to the compositor as its own layer, drawn once and then resized
    // every frame: PR-01's point-cloud images shimmered as that drawing was
    // resized and jumped when it was redrawn at the end, and 53 full-size
    // layers is more than the GPU keeps. Run from script, the strip is redrawn
    // at its real size each frame, and the last frame is the resting one.
    // Here GSAP tweens the zoom's progress and the slots are placed from it.
    const z = { e: 0 };
    const zoom = () => {
      if (canceled) return;
      zoomStartedRef.current = true;
      setPhase("strip");
      const slots = Array.from(rowRef.current?.children ?? []) as HTMLElement[];
      // Started on the zoom's first drawn frame: React's re-render and the
      // browser readying the big images can hold that frame back 150ms, and a
      // clock started before it leapt a quarter of the zoom in one frame
      // (seen on a laptop and on a phone, 7 Nov). GSAP's lag smoothing covers
      // a stall after that.
      rafRef.current = requestAnimationFrame(() => {
        if (canceled) return;
        gsap.to(z, {
          e: 1,
          duration: ZOOM_MS / 1000,
          ease: "row",
          onUpdate: () => {
            // As the window is now: it can change size, or the phone turn,
            // after the wave began, and the zoom ran from the layout before.
            const L = layoutRef.current;
            const scale = L.shrink + (1 - L.shrink) * z.e;
            slots.forEach((el, k) => {
              const at = L.rowStarts[k] + (L.starts[k] - L.rowStarts[k]) * z.e;
              el.style.transform = `${L.vertical ? `translate(0, ${at}px)` : `translate(${at}px, 0)`} scale(${scale})`;
            });
          },
          onComplete: () => {
            setSettled(true);
            setBusy(false);
          },
        });
      });
    };
    const timer = window.setTimeout(() => {
      // Like wakawaka.world, which waits on its hero images: hold the zoom until
      // the images that get big in it are decoded (started when the page
      // opened, below). Never longer than DECODE_WAIT_MS.
      const big = Array.from(overlayRef.current?.querySelectorAll<HTMLImageElement>("img[data-pos]") ?? []).filter(
        (el) => growsLarge[Number(el.dataset.pos)]
      );
      Promise.race([
        Promise.all(big.map((el) => el.decode().catch(() => {}))),
        new Promise((resolve) => setTimeout(resolve, DECODE_WAIT_MS)),
      ]).then(zoom);
    }, settleAt);
    return () => {
      canceled = true;
      clearTimeout(timer);
      gsap.killTweensOf(z);
    };
  }, [arriving]);

  // The rest decode at about the size they're drawn, so in the arrival row they
  // decode as thumbnails, and as the zoom made them bigger each was decoded
  // again, at every doubling: 64 decodes in PR-01's 0.6s zoom (24 Dec), and
  // the frames waited for them. So while the wave runs each is also drawn once
  // at the biggest the zoom shows it, in one pixel behind the clicked image,
  // and that decode then serves every smaller size. Not at full size, which
  // would hold about 10MB for each.
  React.useEffect(() => {
    const row = rowRef.current;
    // Until the zoom is done; then it's 47 images in the way of every redraw.
    if (!arriving || settled || !row) return;
    const box = document.createElement("div");
    box.className = styles.warm;
    const middle = MARGIN + (along[0] * rowSize) / 2;
    if (vertical) box.style.top = `${middle}px`;
    else box.style.left = `${middle}px`;
    for (const k of images.keys()) {
      if (growsLarge[k]) continue;
      const el = document.createElement("img");
      el.alt = "";
      el.decoding = "async";
      el.style[vertical ? "width" : "height"] = `${peaks[k] * stripSize}px`;
      el.src = fileOf(k, false);
      box.append(el);
    }
    // On a direct link the image in front is still fading in.
    const timer = window.setTimeout(() => row.before(box), flew ? 0 : RISE_MS);
    return () => {
      clearTimeout(timer);
      box.remove();
    };
    // The window resized or the phone turned: behind the image's new place.
  }, [arriving, settled, viewport]);

  // After the zoom, the images that started as their 1500px copy, and that the
  // strip shows bigger than it, are upgraded to full size, a couple at a time,
  // the nearest first, ahead before behind. Each is swapped in only once it's
  // loaded and decoded, so it just turns sharper: same size, no flash. One that
  // can't be loaded stays as it is. Until 26 Dec all of them came, from the
  // first to the last: PR-01's 53 were 39MB on a laptop, looked at or not.
  const fullRef = React.useRef({ asked: new Set<number>(), running: 0, gone: false });
  React.useEffect(() => {
    if (!settled) return;
    const full = fullRef.current;
    full.gone = false;
    const next = () => {
      if (full.gone || full.running >= UPGRADE_CONCURRENCY) return;
      const at = currentRef.current;
      const far = (k: number) => (k >= at ? k - at : (at - k) * (UPGRADE_AHEAD / UPGRADE_BEHIND));
      let k = -1;
      for (let i = 0; i < images.length; i++)
        if (!startsFull[i] && (needsFull[i] || startsSmall[i]) && !full.asked.has(i) && far(i) <= UPGRADE_AHEAD && (k < 0 || far(i) < far(k))) k = i;
      if (k < 0) return;
      full.asked.add(k);
      full.running++;
      const img = new Image();
      img.src = fileOf(k, true);
      img
        .decode()
        .catch(() => {})
        .then(() => {
          full.running--;
          if (full.gone) return;
          if (img.naturalWidth) setUpgraded((prev) => new Set(prev).add(k));
          next();
        });
      next();
    };
    next();
    return () => {
      full.gone = true;
    };
  }, [settled, current]);

  // Whatever the exit path, give the canvas back
  React.useEffect(() => releaseTransition, []);

  const fadeClose = () => {
    closingRef.current = true;
    waitingRef.current = false;
    videos.quiet();
    releaseTransition();
    const overlay = overlayRef.current;
    if (overlay) {
      fadeRef.current = gsap.to(overlay, { opacity: 0, duration: 0.3, ease: "css", onComplete: onClose });
    } else {
      onClose();
    }
  };

  // Warm the canvas-size copy of whichever image you're on, so if you close on
  // it the plane has it straight away.
  const currentCanvasUrl = images[current]?.canvasUrl;
  React.useEffect(() => {
    if (currentCanvasUrl) new Image().src = `/${currentCanvasUrl}`;
  }, [currentCanvasUrl]);

  // Home. The gallery has its input back from this frame; the page, which shows
  // nothing any more, is taken down right after it, not in it.
  const landed = () => {
    releaseTransition();
    after(0, onClose);
  };

  // Closed before the plane has handed over to the page: it turns back and
  // flies home from where it is. It used to be let go on the spot, and jumped
  // from mid-flight to its place in the gallery in one frame.
  const turnBack = (sourceKey: string) => {
    const from = getHeroScreenRect();
    if (!from) {
      fadeClose();
      return;
    }
    closingRef.current = true;
    // The page's copy may just have come up over the plane.
    if (heroImgRef.current) heroImgRef.current.style.opacity = "0";
    videos.turnBack();
    beginHeroTween(sourceKey, from, FLIGHT_MS, landed, "out");
    after(CANVAS_RETURN_MS, returnCanvas);
    after(FLIGHT_MS + 400, landed);
  };

  // × or Escape while a move runs. The × shows from the wave on, but did
  // nothing until the zoom had finished.
  const bailOut = () => {
    if (closingRef.current) return;
    const sourceKey = transitionRef.current?.sourceKey;
    if (sourceKey && !handedRef.current) turnBack(sourceKey);
    else fadeClose();
  };

  /**
   * Exit, from whichever image you're on. The plane you opened the project from
   * takes that image: once it's drawing it, the plane re-pins over the image and
   * flies home, shrinking to its canvas size while the camera centres it. Only
   * that image goes: the rest of the strip vanishes the moment you close (the
   * owner's pick in the Strip Flip bench, over the strip shrinking with it). The
   * canvas keeps the new image there.
   */
  const runExit = () => {
    if (busy) {
      bailOut();
      return;
    }
    if (closingRef.current) return;
    const t = transitionRef.current;
    const overlay = overlayRef.current;
    const k0 = current;
    const hero = overlay?.querySelector<HTMLImageElement>(`[data-pos="${k0}"]`);
    const item = images[k0];
    if (!t?.sourceKey || !hero || !overlay || !item) {
      fadeClose();
      return;
    }
    const sourceKey = t.sourceKey;
    closingRef.current = true;
      setInfoOpen(false);
    const video = videos.goHome(k0);
    setHomePicture(video && "picture" in video ? { ...video, key: sourceKey } : null);
    setCanvasPaused(false);
    // Stop the strip wherever it is.
    stopScroll();
    dragRef.current = null;
    setDragging(false);
    setBusy(true);
    setPhase("leaving");

    // The rest of the strip is gone at once, and really gone: made transparent,
    // PR-01's 52 stayed in every frame of the flight home.
    const strip = Array.from(rowRef.current?.children ?? []) as HTMLElement[];
    strip.forEach((el, k) => {
      if (k !== k0) el.style.display = "none";
    });

    const flyHome = () => {
      if (!waitingRef.current) return;
      waitingRef.current = false;
      // A video fitted to the screen is smaller than its place in the strip.
      const r = video && "rect" in video ? video.rect() : hero.getBoundingClientRect();
      video?.leave();
      // Setting the tween before un-hiding means the plane never draws a frame
      // at its old pin.
      beginHeroTween(
        sourceKey,
        { x: r.x, y: r.y, width: r.width, height: r.height },
        FLIGHT_MS,
        landed,
        "out"
      );
      hideTransitionSource(null);
      hero.style.opacity = "0";
      overlay.style.background = "transparent";
      after(CANVAS_RETURN_MS, returnCanvas);
      // If the plane never reports arrival, leave anyway.
      after(FLIGHT_MS + 400, landed);
    };
    waitingRef.current = true;
    swapTransitionSource(sourceKey, item, flyHome);
    // A texture that never arrives shouldn't strand the page.
    after(SWAP_TIMEOUT_MS, () => {
      if (waitingRef.current) fadeClose();
    });
  };

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Showing all of the strip, Escape goes back to where it was.
      if (ovRef.current.on) {
        if (e.key === "Escape") closeOverview(true);
        return;
      }
      // The details are open: Escape puts them away and the project stays.
      if (infoOpen && e.key === "Escape") {
        setInfoOpen(false);
        return;
      }
      // Escape is a bail-out, so it stays live even mid-move — the choreographed
      // exit needs a settled strip to work from, so interrupt with a plain fade.
      // Pressed again while the plane waits for its picture (up to
      // SWAP_TIMEOUT_MS on a slow connection), it fades the page after all.
      if (e.key === "Escape") (waitingRef.current ? fadeClose : runExit)();
      if (phase !== "strip" || busy) return;
      const step = mainLen * KEY_STEP_FRAC;
      const forward = e.key === "ArrowRight" || (vertical && e.key === "ArrowDown");
      const back = e.key === "ArrowLeft" || (vertical && e.key === "ArrowUp");
      if ((forward || back) && infoOpen) setInfoOpen(false);
      if (forward) scrollTo(scrollRef.current.target + step);
      if (back) scrollTo(scrollRef.current.target - step);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  React.useEffect(() => {
    const onWheel = (e: WheelEvent) => {
      // Nothing behind the page should scroll, and a sideways trackpad swipe
      // must not turn into the browser's back gesture.
      e.preventDefault();
      if (phase !== "strip" || busy || ovRef.current.on) return;
      if (infoOpen) setInfoOpen(false);
      // Either axis moves the strip, so a mouse wheel works as well as a trackpad.
      const raw = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      const px = e.deltaMode === 1 ? raw * 16 : e.deltaMode === 2 ? raw * mainLen : raw;
      scrollTo(scrollRef.current.target + px);
    };
    window.addEventListener("wheel", onWheel, { passive: false });
    return () => window.removeEventListener("wheel", onWheel);
  });

  // Click and drag (mouse, pen or finger): the strip follows the pointer, then
  // carries on at the speed it was let go. Along the strip: sideways in a row,
  // up and down in a column.
  const alongPointer = (e: React.PointerEvent) => (vertical ? e.clientY : e.clientX);
  const onPointerDown = (e: React.PointerEvent) => {
    if (phase !== "strip" || busy || (e.pointerType === "mouse" && e.button !== 0)) return;
    if ((e.target as HTMLElement).closest("button, [data-vui]")) return;
    e.preventDefault();
    // Open details close on a press anywhere, and it does nothing else.
    if (infoOpen) {
      setInfoOpen(false);
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    // Another finger on all of the strip: the mask carries on from where the hand is now.
    if (ovRef.current.on) {
      ovRef.current.anchor = handAlong();
      return;
    }
    // A second finger: the strip stops, and pinching in shows all of it.
    if (pointersRef.current.size === 2) {
      clearHold();
      dragRef.current = null;
      pressRef.current = null;
      pinchRef.current = { d0: pinchSpan() };
      return;
    }
    if (pointersRef.current.size > 2) return;
    const slot = (e.target as HTMLElement).closest<HTMLElement>("[data-slot]");
    pressRef.current = { k: slot ? Number(slot.dataset.slot) : -1, x: e.clientX, y: e.clientY };
    stopScroll();
    const pos = scrollRef.current.pos;
    const at = alongPointer(e);
    dragRef.current = { id: e.pointerId, x: at, from: pos, lastX: at, lastT: e.timeStamp, v: 0 };
    setDragging(true);
    // Held still, it shows all of the strip.
    clearHold();
    holdRef.current = { id: e.pointerId, x: e.clientX, y: e.clientY, timer: window.setTimeout(openOverview, HOLD_MS) };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const hand = pointersRef.current.get(e.pointerId);
    if (hand) {
      hand.x = e.clientX;
      hand.y = e.clientY;
    }
    if (ovRef.current.on) {
      moveOverview();
      return;
    }
    if (pinchRef.current) {
      if (pointersRef.current.size >= 2 && pinchSpan() < pinchRef.current.d0 * PINCH_IN) openOverview();
      return;
    }
    const h = holdRef.current;
    if (h && h.id === e.pointerId && Math.hypot(e.clientX - h.x, e.clientY - h.y) > HOLD_SLOP_PX) clearHold();
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId) return;
    const at = alongPointer(e);
    const dt = Math.max(1, e.timeStamp - d.lastT);
    d.v = 0.8 * ((d.lastX - at) / dt) + 0.2 * d.v;
    d.lastX = at;
    d.lastT = e.timeStamp;
    const pos = clamp(d.from - (at - d.x), 0, layoutRef.current.maxScroll);
    scrollRef.current.target = pos;
    applyScroll(pos);
  };
  const onPointerUp = (e: React.PointerEvent) => {
    pointersRef.current.delete(e.pointerId);
    if (holdRef.current?.id === e.pointerId) clearHold();
    // Letting go of all of the strip zooms back in where the mask is.
    if (ovRef.current.on) {
      if (pointersRef.current.size === 0) closeOverview();
      else ovRef.current.anchor = handAlong();
      return;
    }
    if (pinchRef.current && pointersRef.current.size < 2) pinchRef.current = null;
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId) {
      if (!pointersRef.current.size) setDragging(false);
      return;
    }
    dragRef.current = null;
    setDragging(false);
    const v = e.timeStamp - d.lastT > FLING_STALE_MS ? 0 : d.v;
    const press = pressRef.current;
    pressRef.current = null;
    // A press that didn't move is a click: on a video, it centres and plays it.
    if (press && press.k >= 0 && Math.hypot(e.clientX - press.x, e.clientY - press.y) < 5) {
      videos.click(press.k);
      return;
    }
    fling(v);
  };

  if (!images.length) return null;

  return (
    <div
      className={`${styles.overlay} ${vertical ? styles.vertical : ""} ${dragging ? styles.dragging : ""}`}
      ref={overlayRef}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      <button
        type="button"
        className={styles.close}
        onClick={runExit}
        style={phase === "leaving" ? { opacity: 0, transition: "opacity 0.3s ease" } : undefined}
      >
        ×
      </button>

      <div className={`${styles.counter} ${phase === "strip" ? styles.counterShown : ""}`}>{counter}</div>

      <Info id={id} open={infoOpen} shown={phase === "strip"} leaving={phase === "leaving"} onToggle={() => setInfoOpen(!infoOpen)} />

      {videos.controls}

      <div className={styles.row} ref={rowRef}>
        {images.slice(0, joined).map((img, k) => (
          <div
            key={img.url}
            data-slot={k}
            className={`${styles.slot} ${videos.fitted === k ? styles.fitted : ""}`}
            style={{
              // Thick across the strip, long along it; centred across the window.
              ...(vertical
                ? { width: stripSize, height: lengths[k], marginLeft: -stripSize / 2 }
                : { width: lengths[k], height: stripSize, marginTop: -stripSize / 2 }),
              // The zoom runs from script and only hands back here once it's done.
              transform: settled ? `${along2d(starts[k])} scale(1)` : `${along2d(rowStarts[k])} scale(${shrink})`,
            }}
          >
            <img
              ref={k === 0 ? heroImgRef : null}
              data-pos={k}
              src={fileOf(k, upgraded.has(k))}
              alt=""
              draggable={false}
              decoding="async"
              // On a slow connection the images that end up on screen come first.
              fetchPriority={k === 0 || growsLarge[k] ? "high" : "low"}
              className={styles.image}
            />
            {img.type === "video" && (
              <video
                ref={videos.refFor(k)}
                className={styles.video}
                muted
                loop
                playsInline
                preload="none"
                poster={`/${img.midUrl}`}
                // Fitted: longer than the window along the strip, it scales down to fit it.
                style={videos.fitted === k && lengths[k] > mainLen ? { transform: `scale(${mainLen / lengths[k]})` } : undefined}
                onPlaying={() => videos.playing(k)}
              />
            )}
          </div>
        ))}
      </div>

      <div className={styles.mask} ref={maskRef} aria-hidden="true" />
    </div>
  );
}
