import * as React from "react";
import {
  ASPECTS,
  CANVAS_COPIES,
  type Credit,
  FILM_CUTS,
  MID_COPIES,
  PREVIEWS,
  PROJECTS,
  type ProjectEntry,
  SMALL_PREVIEWS,
} from "~/src/projects";
import { fetchAhead, getReady, stopFetching, timeArrival, whenHere } from "./pictures";
import styles from "./style.module.css";

/**
 * The index: the same projects the gallery holds, read as a list instead of a
 * space. One full-width row per project, on white, on one line: name, kind, year
 * or season, and credits, as many as fit with a count of the rest ("+1"), after
 * Play Grounds (play-grounds.studio). Playing a row opens its credits into a
 * list of role and name, hanging from the row. The active row shows its images
 * centred on screen, above every other row but under that row itself: its text,
 * playhead and line, which run along the row's top.
 *
 * Each row is also a player. Cursor x across the row maps to an image, so
 * sweeping left to right reads the whole album, and a square playhead on the
 * row's line follows the cursor exactly. A click plays a slideshow from the
 * image under the cursor: the square turns into a triangle running across the
 * row, and at the end of a project it carries on into the next one down the
 * list, for as long as the hand stays still. The index doesn't open projects.
 *
 * The gallery's split, carried over: the list opens centred in the window, and
 * clicking a row moves it until that row's line is the centre line of the
 * window, where it stays. As a slideshow moves on, the line holds still: one
 * project's names fade off it and the next one's fade in. The list only ever moves while the hand is still, and the first
 * real movement stops the slideshow, so nothing moves under a moving cursor.
 * Clicking again (anywhere) stops it exactly where it is, and while the hand
 * stays still another click carries on from there; moving the mouse, or
 * scrolling, stops it and the row under the cursor takes over. When the last
 * project has played, the page goes back to how it arrived.
 *
 * Going idle fades the other rows back to leave the picture clear, after Julia
 * Plaza (juliaplaza.com).
 *
 * With no row active, the preview isn't left empty for long: one image picked
 * at random shows when the page opens, and again AMBIENT_MS after the cursor
 * leaves the list (blank until then), fading in slowly since nobody is driving.
 * A stand-in until the gallery-to-index transition exists.
 */

/**
 * The playhead moves with the cursor; the picture waits this long before
 * following. At ten images across ~700px a fast sweep crosses a cell every
 * ~30ms, which strobes the whole album instead of showing you any of it. Ninety
 * milliseconds sits under the threshold where a deliberate placement feels
 * delayed, so it costs nothing when you stop and buys everything when you
 * don't. This is the number to turn if the scrub feels wrong.
 */
const COMMIT_MS = 90;
/** Slideshow pace while a row is playing (the owner found 1.5s too fast). */
const PLAY_MS = 3000;
/**
 * A film stays until its loop cuts to another shot, so the slideshow moves on
 * at a cut and not in the middle of a shot (the owner, 26 Dec): the cut nearest
 * PLAY_MS, the later of two as near, and none after this long. Nearly always
 * that is where the loop's first piece ends, 4 s at most.
 */
const FILM_MAX_MS = 4000;
/** How long before that cut a film fading out stops on its picture: about two frames. */
const FILM_HOLD_MS = 60;
/** How long the slideshow stays on a picture. */
const stayOf = (url: string | undefined) => {
  let stay: number | null = null;
  for (const cut of (url && FILM_CUTS.get(url)) || []) {
    const ms = cut * 1000;
    if (ms > FILM_MAX_MS + FILM_HOLD_MS) break;
    if (stay === null || Math.abs(ms - PLAY_MS) <= Math.abs(stay - PLAY_MS) + FILM_HOLD_MS) stay = ms;
  }
  return Math.round(stay ?? PLAY_MS);
};
/** How far the pointer can drift during a slideshow before it counts as moving and takes over. */
const TWITCH_PX = 10;
/**
 * How long the list takes to bring a row onto the centre line: one row's move
 * (a step of the reel) takes LIFT_ROW_MS, and farther moves take longer, by the
 * square root of the distance, up to LIFT_MAX_MS. One fixed time made a ten-row
 * move ten times faster than a one-row step.
 */
const LIFT_ROW_MS = 500;
const LIFT_MAX_MS = 1500;
/** Crossfade layers kept at once; only the oldest (already fading out) get cut. */
const MAX_LAYERS = 4;
/** The scrub dissolve in `style.module.css`: how fast a stopped slideshow's fades are cut short. */
const SCRUB_FADE_MS = 250;
/** The longest fade-out in `style.module.css`, plus slack: an outgoing layer is gone by then. */
const FADE_CLEANUP_MS = 2300;
/** How long an open row takes to close (style.module.css, --grow and --lift), plus slack. */
const CLOSE_MS = 350;
/** How long with no pointer, wheel or key before the other rows fade back (Julia Plaza's 4s). */
const IDLE_MS = 4000;
/** After the cursor leaves the list, how long the preview stays blank before a random image. */
const AMBIENT_MS = 4000;
/** By when the page has opened: the rows and the picture have faded in (style.module.css, the opening). */
const OPENED_MS = 2000;

/** Where the preview is hidden, and with it the split: the list just sits centred. */
const NO_SPLIT = "(hover: none), (max-width: 53em)";

/** Where the index is the phone's (PhoneIndex): on phones, and on every touch
 *  screen, however wide. A tablet or a phone on its side got the laptop's,
 *  whose pictures need a cursor: a tap dimmed the other rows and showed none. */
const PHONE_INDEX = "(max-width: 37.5em), (hover: none), (pointer: coarse)";
/** A phone on its side: a row's pictures would open below the screen (PhoneIndex). */
const SIDEWAYS_PHONE = "(orientation: landscape) and (max-height: 31.25em)";
/** …and there this much of the 24px under its pictures may stay off the screen: all of it, and the open row's line ran through the nav. */
const UNDER_STRIP_PX = 12;
/** How long a phone's row takes to fold open or shut (style.module.css, .phoneOpen). */
const FOLD_MS = 300;
/** How tall a phone's strip of images is (style.module.css, .phoneStrip): the
 *  height the canvas drew it at. Each image's file is picked for it. */
const STRIP_PX = 220;
/** How long after a phone's strip last moved it counts as stopped: the playhead
 *  is the triangle while the strip moves, under a finger or gliding on, and the
 *  square again once it stops. */
const STILL_MS = 150;

/**
 * `?rows=40` repeats the projects to that many rows, to see how the index
 * behaves once there are more projects than fit. A test aid; nothing links to it.
 */
function listedProjects(): ProjectEntry[] {
  const rows = Number(new URLSearchParams(window.location.search).get("rows"));
  if (!(rows > PROJECTS.length)) return PROJECTS;
  return Array.from({ length: Math.min(rows, 500) }, (_, i) => PROJECTS[i % PROJECTS.length]);
}

/** The site's row-move curve, cubic-bezier(0.42, 0, 0.58, 1), for the list's moves, which run in script. */
function rowMoveEase(t: number) {
  const x = (u: number) => 3 * 0.42 * u * (1 - u) ** 2 + 3 * 0.58 * u ** 2 * (1 - u) + u ** 3;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (x(mid) < t) lo = mid;
    else hi = mid;
  }
  const u = (lo + hi) / 2;
  return 3 * u * u - 2 * u * u * u;
}

/**
 * The file the index shows for an image: the 1500px copy (the owner, 2 Nov,
 * after trying the 1000px canvas copy, which was a little soft at the index's
 * size on retina), or the 3000px one at `/index?copy=3000`, to compare. Images
 * are still known by their full-size url everywhere else (sizes, order, the
 * preview's layers).
 */
const FULL_SIZE = new URLSearchParams(window.location.search).get("copy") === "3000";
const fileFor = (url: string) => `/${FULL_SIZE ? url : (MID_COPIES.get(url) ?? url)}`;

/**
 * The handover, one project's last picture giving way to the next project, is a
 * title card (the owner's pick of two, 24 Dec): nothing moves. The line stays
 * where it is, the names fade off it in CARD_OUT_MS, and the next project's
 * fade in on the same line in CARD_IN_MS, while the picture dissolves
 * (style.module.css, .cardOut and .cardIn). Until then the next row rose onto
 * the line in half a second, well ahead of the picture's two.
 */
const CARD_OUT_MS = 500;
const CARD_IN_MS = 700;

/** Every Work image, for the random picks. */
const ALL_IMAGES = PROJECTS.flatMap((project) => project.images);

/** Any Work image but `except`, so a new pick never repeats what was just on screen. */
function randomImage(except: string | null) {
  const pool = ALL_IMAGES.filter((url) => url !== except);
  return pool[Math.floor(Math.random() * pool.length)] ?? null;
}

/** Where the playhead sits, in images (image i has the stretch from i to i + 1), and how it gets there. */
type Spot = { pos: number; transition: string };
/** A row, and the cursor's x across it. */
type Cursor = { index: number; el: HTMLElement; x: number };

/** The index: a phone's own version on phones and touch screens, the laptop's everywhere else. */
export function IndexPage(props: { leaving?: boolean }) {
  return useMediaQuery(PHONE_INDEX) ? <PhoneIndex {...props} /> : <DesktopIndex {...props} />;
}

function useMediaQuery(query: string) {
  return React.useSyncExternalStore(
    (change) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", change);
      return () => list.removeEventListener("change", change);
    },
    () => window.matchMedia(query).matches
  );
}

function DesktopIndex({ leaving = false }: { leaving?: boolean }) {
  const [projects] = React.useState(listedProjects);
  /** The lit row: under the cursor, or the one a slideshow has carried on to. */
  const [active, setActive] = React.useState<number | null>(null);
  /**
   * Where the playhead is heading, and how. Held outside the page's state: it
   * changes with every move of the cursor, and only the playhead is redrawn.
   */
  const [spots] = React.useState(createSpots);
  const setSpot = spots.set;
  /** Which image the preview is showing — follows the head after COMMIT_MS. */
  const [shown, setShown] = React.useState(0);
  const [playing, setPlaying] = React.useState(false);
  const idle = useIdle(IDLE_MS);
  /**
   * The page has opened. The picture's place is taken off the page in a narrow
   * window, and brought back it would run its opening fade again, a second late.
   */
  const [opened, setOpened] = React.useState(false);
  React.useEffect(() => {
    const timer = window.setTimeout(() => setOpened(true), OPENED_MS);
    return () => window.clearTimeout(timer);
  }, []);
  /**
   * The image shown while no row is active: a random pick on arrival (at the
   * usual quick dissolve), and another AMBIENT_MS after leaving the list (slow).
   */
  const [ambient, setAmbient] = React.useState<{ src: string | null; slow: boolean } | null>(() => ({
    src: randomImage(null),
    slow: false,
  }));
  const ambientRef = React.useRef<number | null>(null);

  // The active row and head are mirrored in refs because two mousemoves can
  // land inside one render, and the slideshow's timer runs outside React: both
  // must read the latest, not a stale render's. The head is also where playback
  // starts, so a click mid-commit plays the image under the cursor.
  const activeRef = React.useRef<number | null>(null);
  const headRef = React.useRef(0);
  const commitRef = React.useRef<number | null>(null);
  const playRef = React.useRef<number | null>(null);
  /** Where the hand really is: the pointer's last position, from real movement only. */
  const handRef = React.useRef<{ x: number; y: number } | null>(null);
  /** Where the cursor was when the slideshow started, to tell a twitch from a move. */
  const originRef = React.useRef<{ x: number; y: number } | null>(null);
  /** The lit row was reached with the keyboard: it stays lit as the page scrolls, until the hand takes over. */
  const byKeyRef = React.useRef(false);
  /** The last click a row answered, so the window doesn't answer it again. */
  const answeredClickRef = React.useRef<Event | null>(null);
  /**
   * A slideshow stopped where it is: until the hand moves, a click carries on.
   * `at` is where the hand was when it stopped (null if played by keyboard).
   */
  const pausedRef = React.useRef<{ at: { x: number; y: number } | null } | null>(null);
  /**
   * Where the playhead was when the tab was hidden mid-slideshow, or null. A
   * hidden page gets no frames but its timers go on, so the pictures moved
   * ahead of the playhead: the slideshow waits there until the tab is back.
   */
  const hiddenAtRef = React.useRef<number | null>(null);
  /** Stops waiting for the slideshow's next picture, while a beat is held for it (beat). */
  const heldRef = React.useRef<(() => void) | null>(null);
  /** Mirrors pausedRef for the styles: a stopped row stays as quiet as a playing one. */
  const [stoppedHere, setStoppedHere] = React.useState(false);
  const setPaused = (paused: { at: { x: number; y: number } | null } | null) => {
    pausedRef.current = paused;
    setStoppedHere(paused !== null);
  };
  const mainRef = React.useRef<HTMLElement>(null);
  const listRef = React.useRef<HTMLUListElement>(null);
  /**
   * Where the list is headed: `scroll`, the page's scroll position, and
   * `shift`, how far the list is drawn below its place (never above). Raising
   * a row onto the centre line is a scroll, so the page always knows where the
   * rows are and every one can be scrolled back to. Only bringing a row down
   * at the very top, where there's nothing to scroll, is a shift.
   */
  const aimRef = React.useRef({ scroll: 0, shift: 0 });
  /** The shift as drawn right now, mid-move included. */
  const shiftRef = React.useRef(0);
  /**
   * Room below the list beyond the page's own end: only as much as a raised
   * row needs to reach the centre line, and it melts away as the user scrolls
   * back up. At rest there's none, so the page ends at the last row.
   */
  const roomRef = React.useRef(0);
  const roomElRef = React.useRef<HTMLDivElement>(null);
  const innerRef = React.useRef<HTMLDivElement>(null);
  /** The scroll position the list's own move last set, to tell it from the user's. */
  const ownScrollRef = React.useRef<number | null>(null);
  /** Where the user last left the page by scrolling it themselves, which a reset keeps. */
  const userScrollRef = React.useRef(0);
  const moveRef = React.useRef<number | null>(null);
  /** A handover under way: the old names going, or the next ones coming. */
  const [passing, setPassing] = React.useState<"out" | "in" | null>(null);
  /** The next project's first picture, on screen before its row is. */
  const [early, setEarly] = React.useState<string | null>(null);
  const passRef = React.useRef<number | null>(null);
  /** The row coming up while the old names fade out, or null. */
  const comingRef = React.useRef<number | null>(null);
  const rowsRef = React.useRef<(HTMLButtonElement | null)[]>([]);
  /** Until when an open row, or one closing, has the rows below it out of their places. */
  const openUntilRef = React.useRef(0);

  const clearCommit = () => {
    if (commitRef.current !== null) window.clearTimeout(commitRef.current);
    commitRef.current = null;
  };
  const clearAmbient = () => {
    if (ambientRef.current !== null) window.clearTimeout(ambientRef.current);
    ambientRef.current = null;
  };
  /** The handover is over, or cut short. */
  const endPass = () => {
    if (passRef.current !== null) window.clearTimeout(passRef.current);
    passRef.current = null;
    comingRef.current = null;
    setPassing(null);
    setEarly(null);
  };
  const stopPlaying = () => {
    endPass();
    if (playRef.current !== null) window.clearTimeout(playRef.current);
    playRef.current = null;
    originRef.current = null;
    hiddenAtRef.current = null;
    heldRef.current?.();
    heldRef.current = null;
    setPlaying(false);
  };
  React.useEffect(
    () => () => {
      clearCommit();
      clearAmbient();
      stopFetching();
      heldRef.current?.();
      if (passRef.current !== null) window.clearTimeout(passRef.current);
      if (moveRef.current !== null) cancelAnimationFrame(moveRef.current);
      if (playRef.current !== null) window.clearTimeout(playRef.current);
    },
    []
  );

  /**
   * Fetch the rest of the lit row's pictures ahead (pictures.ts), so scrubbing
   * and the slideshow find them there. While hovering, the nearest to the one
   * under the cursor first; while playing, the ones coming up, then the start
   * of the next project, ready for the handover. `arrived`: the row was just lit.
   */
  const warm = (arrived: boolean) => {
    const index = activeRef.current;
    if (index === null) return;
    const head = headRef.current;
    const { images } = projects[index];
    const near = images.map((_, i) => i).filter((i) => i !== head);
    if (playRef.current === null) near.sort((a, b) => Math.abs(a - head) - Math.abs(b - head));
    const ahead = playRef.current === null ? near : near.filter((i) => i > head);
    const coming = playRef.current === null ? [] : (projects[index + 1]?.images.slice(0, 2) ?? []);
    const behind = playRef.current === null ? [] : near.filter((i) => i < head);
    fetchAhead([...ahead.map((i) => images[i]), ...coming, ...behind.map((i) => images[i])].map(fileFor), arrived);
    const next = nextUp();
    if (playRef.current !== null && next) getReady(fileFor(next));
  };

  /** The picture the slideshow shows next: this project's, or the next project's first; none at the end of the list. */
  const nextUp = (): string | undefined => {
    const index = activeRef.current;
    if (index === null) return undefined;
    return projects[index].images[headRef.current + 1] ?? projects[index + 1]?.images[0];
  };

  /** How long the slideshow stays on the picture showing (stayOf). */
  const stayNow = () => stayOf(activeRef.current === null ? undefined : projects[activeRef.current].images[headRef.current]);

  /** Light a row, showing image `head` straight away. */
  const activate = (index: number, head: number) => {
    clearCommit();
    activeRef.current = index;
    headRef.current = head;
    setActive(index);
    setShown(head);
    setPaused(null);
    clearAmbient();
    setAmbient(null);
    warm(true);
  };

  /**
   * Point the index at the cursor: the playhead sits exactly under it, and the
   * picture follows the cell it's in after COMMIT_MS. Measured live rather than
   * cached, so the mapping stays true if the list scrolls or the window resizes.
   */
  const follow = ({ index, el, x }: Cursor) => {
    const n = projects[index].images.length;
    const r = el.getBoundingClientRect();
    const f = Math.min(1, Math.max(0, (x - r.left) / r.width));
    const i = Math.min(n - 1, Math.floor(f * n));
    setSpot({ pos: f * n, transition: "none" });
    if (index !== activeRef.current) {
      activate(index, i);
      return;
    }
    if (i === headRef.current) return;
    headRef.current = i;
    warm(false);
    clearCommit();
    commitRef.current = window.setTimeout(() => setShown(i), COMMIT_MS);
  };

  /** How far a row on screen now will be from here once the list has arrived. */
  const toAim = () => {
    const scroll = mainRef.current?.scrollTop ?? 0;
    return scroll - aimRef.current.scroll + (aimRef.current.shift - shiftRef.current);
  };

  const drawShift = (px: number) => {
    shiftRef.current = px;
    if (listRef.current) listRef.current.style.top = `${px}px`;
  };

  /** Stop the list where it is, mid-move or not. */
  const holdList = () => {
    if (moveRef.current !== null) cancelAnimationFrame(moveRef.current);
    moveRef.current = null;
    aimRef.current = { scroll: mainRef.current?.scrollTop ?? 0, shift: shiftRef.current };
  };

  /** The room below the list needed to scroll to `scroll`: none within the page's own end. */
  const roomFor = (scroll: number) => {
    const main = mainRef.current;
    const inner = innerRef.current;
    if (!main || !inner) return 0;
    return Math.max(0, scroll - (inner.offsetHeight - main.clientHeight));
  };

  const setRoom = (px: number) => {
    roomRef.current = px;
    if (roomElRef.current) roomElRef.current.style.height = `${px}px`;
  };

  /** Move the list to `aim` over `ms`, scroll and shift together, on the row-move curve. */
  const moveList = (aim: { scroll: number; shift: number }, ms: number) => {
    const main = mainRef.current;
    if (!main) return;
    if (moveRef.current !== null) cancelAnimationFrame(moveRef.current);
    aimRef.current = aim;
    // Room for the whole way there (shrinking it mid-move would clip the scroll),
    // trimmed to what the end needs once it's arrived.
    setRoom(Math.max(roomRef.current, roomFor(aim.scroll)));
    const from = { scroll: main.scrollTop, shift: shiftRef.current };
    const start = performance.now();
    const step = (now: number) => {
      const k = Math.min(1, (now - start) / ms);
      const eased = rowMoveEase(k);
      main.scrollTop = from.scroll + (aim.scroll - from.scroll) * eased;
      ownScrollRef.current = main.scrollTop;
      drawShift(k < 1 ? from.shift + (aim.shift - from.shift) * eased : aim.shift);
      moveRef.current = k < 1 ? requestAnimationFrame(step) : null;
      if (k === 1) setRoom(roomFor(aim.scroll));
    };
    moveRef.current = requestAnimationFrame(step);
  };

  /**
   * The row under (x, y) where the list is settling. A hand that starts moving
   * mid-slide gets the row it will be over, not one passing under it. The same
   * once a played row's credits are closing: the rows below it are sliding back
   * up, so the one lit is the one that ends up under the cursor.
   */
  const rowAt = (x: number, y: number) => {
    const closing = performance.now() < openUntilRef.current;
    // At rest, whatever is really under the cursor: a nav button over a row
    // in a long list is the nav, not the row.
    if (moveRef.current === null) {
      const hit = document.elementFromPoint(x, y)?.closest("button");
      const index = hit ? rowsRef.current.indexOf(hit as HTMLButtonElement) : -1;
      if (!closing || (hit && index < 0)) return index >= 0 ? { index, el: rowsRef.current[index] as HTMLButtonElement } : null;
    }
    const shift = toAim();
    for (const [index, el] of rowsRef.current.entries()) {
      if (!el) continue;
      const r = el.getBoundingClientRect();
      const now = closing ? getComputedStyle(el) : null;
      const top = r.top + shift - (now ? Number.parseFloat(now.top) || 0 : 0);
      const bottom = top + r.height - (now ? Number.parseFloat(now.getPropertyValue("--grow")) || 0 : 0);
      if (x >= r.left && x < r.right && y >= top && y < bottom) return { index, el };
    }
    return null;
  };

  /** Put the list at `aim` at once. */
  const placeList = (aim: { scroll: number; shift: number }) => {
    const main = mainRef.current;
    if (!main) return;
    if (moveRef.current !== null) cancelAnimationFrame(moveRef.current);
    moveRef.current = null;
    aimRef.current = aim;
    setRoom(roomFor(aim.scroll));
    main.scrollTop = aim.scroll;
    ownScrollRef.current = main.scrollTop;
    drawShift(aim.shift);
  };

  /**
   * Move the list until this row's line (its top) is the centre line of the
   * window; `atOnce`, with no move.
   */
  const centre = (el: HTMLElement | null | undefined, atOnce = false) => {
    const main = mainRef.current;
    if (!el || !main || window.matchMedia(NO_SPLIT).matches) return;
    // How far below the centre line the row's line will be, once the list has
    // arrived. Measured where the row sits in the list, without the slide an
    // open row above gives it (--lift): that row is closing as this one opens.
    const lift = Number.parseFloat(getComputedStyle(el).top) || 0;
    const by = el.getBoundingClientRect().top - lift + toAim() - window.innerHeight / 2;
    const raised = aimRef.current.scroll - aimRef.current.shift + by;
    // Up is a scroll (growing room below if the page ends too soon); down past
    // the top is a shift.
    const aim = raised >= 0 ? { scroll: raised, shift: 0 } : { scroll: 0, shift: -raised };
    if (atOnce) {
      placeList(aim);
      return;
    }
    const rows = Math.abs(by) / el.offsetHeight;
    moveList(aim, Math.min(LIFT_MAX_MS, LIFT_ROW_MS * Math.sqrt(Math.max(1, rows))));
  };

  /** Where the playhead is right now, mid-glide included, in cells: as drawn, or by the clock where it isn't (narrow windows). */
  const spotNow = () => {
    const index = activeRef.current;
    const row = index === null ? null : rowsRef.current[index];
    const mark = row?.querySelector<HTMLElement>(`.${styles.playhead}`);
    if (index === null || !row || !mark) return headRef.current + 0.5;
    const { left, display } = getComputedStyle(mark);
    if (display === "none") return spots.at();
    return (Number.parseFloat(left) / row.clientWidth) * projects[index].images.length;
  };

  /**
   * Stop exactly where it is: the project and image stay, and the playhead
   * freezes on the spot, a square now. Until the hand moves, a click carries on.
   */
  const stopHere = () => {
    // Stopped while the names change: it stops on the project coming up.
    const turning = comingRef.current !== null;
    if (turning) turnCard();
    const pos = turning ? CARD_OUT_MS / stayNow() : spotNow();
    stopPlaying();
    setSpot({ pos, transition: "none" });
    setPaused({ at: handRef.current });
  };

  /**
   * Run the slideshow from `at`, a point in the current image's stretch of the
   * row: the playhead carries on at the slideshow's speed (one image's stretch
   * in that image's stay) to the end of that stretch, where the next image comes
   * up, and so on. Starting mid-image is starting mid-way through it.
   */
  const runFrom = (at: number) => {
    const end = headRef.current + 1;
    const left = Math.max(0, end - at) * stayNow();
    setPlaying(true);
    setSpot({ pos: end, transition: `${left}ms linear` });
    playRef.current = window.setTimeout(beat, left);
    warm(false);
  };

  /**
   * One beat of the slideshow: on to the next picture, if it has arrived. On a
   * slow connection the beat is held, the playhead waiting at the end of its
   * stretch, until it has: moving on regardless, a picture slower than its stay
   * never got its turn, and the names went by over one old picture.
   */
  const beat = () => {
    const next = nextUp();
    if (playRef.current !== null) window.clearTimeout(playRef.current);
    const go = () => {
      heldRef.current = null;
      playRef.current = window.setTimeout(beat, stayOf(next));
      advance();
    };
    if (!next) {
      go();
      return;
    }
    let gone = false;
    const stopWaiting = whenHere(fileFor(next), () => {
      gone = true;
      go();
    });
    if (!gone) heldRef.current = stopWaiting;
  };

  /** Carry on from exactly where it stopped, as if it never had. */
  const resume = () => {
    setPaused(null);
    if (activeRef.current === null) return;
    originRef.current = handRef.current;
    runFrom(spotNow());
  };

  /** No row under the cursor: blank for a moment, then something to look at again. */
  const endHover = () => {
    const index = activeRef.current;
    const last = index === null ? null : projects[index].images[headRef.current];
    clearCommit();
    stopFetching();
    setPaused(null);
    activeRef.current = null;
    setActive(null);
    clearAmbient();
    ambientRef.current = window.setTimeout(() => {
      setAmbient({ src: randomImage(last), slow: true });
      settleList();
    }, AMBIENT_MS);
  };

  /**
   * The last project has played: the page goes back to how it arrived (the
   * owner, 24 Dec; it used to stop there, where a click did nothing). No row is
   * lit, the list returns to its place, and the last picture dissolves into a
   * random one.
   */
  const finish = () => {
    const index = activeRef.current;
    const last = index === null ? null : projects[index].images[headRef.current];
    stopPlaying();
    clearCommit();
    clearAmbient();
    stopFetching();
    activeRef.current = null;
    setActive(null);
    setAmbient({ src: randomImage(last), slow: true });
    userScrollRef.current = 0;
    settleList();
  };

  /** Where the user last left the list, within the page's own end. */
  const placeLeft = () => {
    const main = mainRef.current;
    const inner = innerRef.current;
    const end = main && inner ? Math.max(0, inner.offsetHeight - main.clientHeight) : 0;
    return { scroll: Math.min(userScrollRef.current, end), shift: 0 };
  };

  /**
   * After a while with no row under the cursor, the list goes back to where the
   * user last left it themselves, undoing only what clicks and the reel moved:
   * a short list is centred again, as on landing, and a long one keeps the
   * user's own place. Any room below melts away with it.
   */
  const settleList = () => {
    const aim = placeLeft();
    const now = aimRef.current;
    const by = Math.abs(now.scroll - now.shift - aim.scroll);
    if (by < 1) return;
    const rows = by / (rowsRef.current[0]?.offsetHeight || 1);
    moveList(aim, Math.min(LIFT_MAX_MS, LIFT_ROW_MS * Math.sqrt(Math.max(1, rows))));
  };

  /** The hand moved: stop the slideshow, and the row under the cursor takes over. */
  const handBack = () => {
    const pointer = handRef.current;
    if (!pointer) {
      stopHere();
      return;
    }
    stopPlaying();
    const row = rowAt(pointer.x, pointer.y);
    if (!row) {
      endHover();
      return;
    }
    follow({ ...row, x: pointer.x });
    // Straight to the image under the cursor: the dwell is for sweeps, not a stop.
    clearCommit();
    setShown(headRef.current);
  };

  /**
   * The row is the project's timeline, edge to edge: each image has its own
   * stretch of it, and while playing the playhead crosses image i's stretch at
   * constant speed during that image's stay, so it is always over the image
   * showing (as the cursor is when hovering).
   */
  const glideThrough = (i: number) => {
    setSpot({ pos: i + 1, transition: `${stayNow()}ms linear` });
  };

  /** One beat of the slideshow: the next image, the next project down the list, or the end. */
  const advance = () => {
    const index = activeRef.current;
    if (index === null) return;
    const next = headRef.current + 1;
    if (next < projects[index].images.length) {
      headRef.current = next;
      setShown(next);
      warm(false);
      glideThrough(next);
      return;
    }
    if (index + 1 >= projects.length) {
      finish();
      return;
    }
    // The next project's first picture starts to dissolve in, and the names go.
    comingRef.current = index + 1;
    setEarly(projects[index + 1].images[0]);
    setPassing("out");
    passRef.current = window.setTimeout(turnCard, CARD_OUT_MS);
  };

  /**
   * The old names have gone, so the list is put with the next row's line on
   * the centre line, unseen, and its names fade in there. Its first picture has
   * been up since they started to go, and the playhead starts that far along.
   */
  const turnCard = () => {
    const next = comingRef.current;
    if (next === null) return;
    endPass();
    activate(next, 0);
    centre(rowsRef.current[next], true);
    setPassing("in");
    passRef.current = window.setTimeout(endPass, CARD_IN_MS);
    setSpot({ pos: CARD_OUT_MS / stayNow(), transition: "none" });
    const id = playRef.current;
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (playRef.current === id && activeRef.current === next && headRef.current === 0) {
          setSpot({ pos: 1, transition: `${stayNow() - CARD_OUT_MS}ms linear` });
        }
      })
    );
  };

  /** Play from the image under the cursor, or, while playing, stop where it is. */
  const onClick = (e: React.MouseEvent<HTMLButtonElement>, clicked: number) => {
    answeredClickRef.current = e.nativeEvent;
    if (playRef.current !== null) {
      stopHere();
      return;
    }
    if (pausedRef.current) {
      resume();
      return;
    }
    // detail is 0 for a click from the keyboard, which has no cursor to measure.
    const origin = e.detail > 0 ? { x: e.clientX, y: e.clientY } : null;
    // The row that's lit: while the list settles, not the one passing under the cursor.
    const { index, el } = (origin && rowAt(origin.x, origin.y)) || { index: clicked, el: e.currentTarget };
    if (origin) {
      handRef.current = origin;
      follow({ index, el, x: origin.x });
    } else if (activeRef.current !== index) {
      activate(index, 0);
    }
    clearCommit();
    setShown(headRef.current);
    byKeyRef.current = origin === null;
    // Played by keyboard, the hand is wherever it last was: only a real move stops it.
    originRef.current = origin ?? handRef.current;
    // From the click's point on the timeline; from the image's start by keyboard.
    const r = el.getBoundingClientRect();
    const n = projects[index].images.length;
    runFrom(origin ? Math.min(n, Math.max(0, ((origin.x - r.left) / r.width) * n)) : headRef.current);
    // The played row rises until its line is the centre line of the window.
    centre(el);
  };

  // The page takes the keyboard as it opens, so the arrows, Page Down and the
  // like scroll it: it's the page that scrolls, not the window, and keys go to
  // whatever has the focus (the nav's link, on the way here).
  React.useEffect(() => mainRef.current?.focus({ preventScroll: true }), []);

  // The hand, watched at the window: the raised list can leave the cursor over
  // no row at all, where row events never fire.
  React.useEffect(() => {
    const listening = new AbortController();
    window.addEventListener(
      "pointermove",
      (move) => {
        const hand = handRef.current;
        if (hand && hand.x === move.clientX && hand.y === move.clientY) return;
        const now = { x: move.clientX, y: move.clientY };
        handRef.current = now;
        // Stopped where it was: a still hand can carry on with a click; a
        // moving one ends that, and hovering takes over.
        const paused = pausedRef.current;
        if (paused) {
          paused.at ??= now;
          if (Math.hypot(now.x - paused.at.x, now.y - paused.at.y) <= TWITCH_PX) return;
          setPaused(null);
        }
        if (playRef.current !== null) {
          // A still hand keeps it playing; a moving one takes over.
          originRef.current ??= now;
          if (Math.hypot(now.x - originRef.current.x, now.y - originRef.current.y) <= TWITCH_PX) return;
          byKeyRef.current = false;
          handBack();
          return;
        }
        // Hovering. Only real movement points at a row: rows moving under a
        // still cursor (a raise, the reel, the list settling) fire mouse events
        // too, which is why rows have no hover handlers of their own.
        if (move.pointerType === "touch") return;
        byKeyRef.current = false;
        const row = rowAt(move.clientX, move.clientY);
        if (row) follow({ ...row, x: move.clientX });
        else if (activeRef.current !== null) endHover();
      },
      { passive: true, signal: listening.signal }
    );
    // Leaving the window is leaving the list: it stops a slideshow, and the
    // preview goes blank, then a random image and the list settles, as after
    // any other leave.
    document.documentElement.addEventListener(
      "mouseleave",
      () => {
        setPaused(null);
        if (playRef.current !== null) stopPlaying();
        if (activeRef.current !== null) endHover();
      },
      { signal: listening.signal }
    );
    // The tab hidden mid-slideshow: it waits, and carries on from the same point.
    document.addEventListener(
      "visibilitychange",
      () => {
        if (document.visibilityState === "hidden") {
          if (playRef.current === null || hiddenAtRef.current !== null) return;
          const turning = comingRef.current !== null;
          if (turning) turnCard();
          const at = turning ? CARD_OUT_MS / stayNow() : spotNow();
          hiddenAtRef.current = at;
          heldRef.current?.();
          heldRef.current = null;
          window.clearTimeout(playRef.current);
          setSpot({ pos: at, transition: "none" });
        } else if (hiddenAtRef.current !== null) {
          const at = hiddenAtRef.current;
          hiddenAtRef.current = null;
          // A hidden page may not have drawn the playhead stopped at `at`; read,
          // it is, or the glide it was on would count as never interrupted.
          spotNow();
          runFrom(at);
        }
      },
      { signal: listening.signal }
    );
    // The window changed size: a played row's line stays the centre line, and
    // where there's no split (narrow windows) the list goes back to its place.
    window.addEventListener(
      "resize",
      () => {
        if (window.matchMedia(NO_SPLIT).matches) {
          if (shiftRef.current > 0 || roomRef.current > 0) placeList(placeLeft());
        } else if (activeRef.current !== null && (playRef.current !== null || pausedRef.current)) {
          centre(rowsRef.current[activeRef.current], true);
        }
      },
      { signal: listening.signal }
    );
    // A click anywhere stops it where it is, or carries on, even over no row; not
    // one on another control (the nav, Dark), which has its own answer.
    window.addEventListener(
      "click",
      (click) => {
        if (click === answeredClickRef.current) return;
        if (click.target instanceof Element && click.target.closest("button, a, input")) return;
        if (playRef.current !== null) stopHere();
        else if (pausedRef.current) resume();
      },
      { signal: listening.signal }
    );
    // Scrolling counts as moving: the rows move under the cursor, so it stops a
    // slideshow, ends a stop's carry-on, and the row now under it takes over.
    // With the keyboard there's no hand on the page: scrolling stops a slideshow
    // where it is, and the row it's on stays lit.
    const scrolled = () => {
      const hand = handRef.current;
      if (!hand || byKeyRef.current) {
        if (playRef.current !== null) stopHere();
        return;
      }
      setPaused(null);
      if (playRef.current !== null) {
        handBack();
        return;
      }
      const row = rowAt(hand.x, hand.y);
      if (row) follow({ ...row, x: hand.x });
      else if (activeRef.current !== null) endHover();
    };
    mainRef.current?.addEventListener(
      "scroll",
      () => {
        // The list's own moves scroll the page too; only the user's count.
        const main = mainRef.current;
        if (main && ownScrollRef.current !== null && Math.abs(main.scrollTop - ownScrollRef.current) < 1) return;
        ownScrollRef.current = null;
        holdList();
        // Scrolling back up melts away room a raised row needed; never below
        // what the current position needs, so nothing jumps.
        if (main) {
          setRoom(roomFor(main.scrollTop));
          userScrollRef.current = main.scrollTop;
        }
        scrolled();
      },
      { passive: true, signal: listening.signal }
    );
    // Scrolling up at the top, with a row brought down there: there's nothing
    // left to scroll, so the list itself goes back up, towards its place.
    mainRef.current?.addEventListener(
      "wheel",
      (wheel) => {
        byKeyRef.current = false;
        const main = mainRef.current;
        const dy = wheel.deltaMode === 1 ? wheel.deltaY * 16 : wheel.deltaY;
        if (!main || dy >= 0 || main.scrollTop > 0 || shiftRef.current <= 0) return;
        holdList();
        drawShift(Math.max(0, shiftRef.current + dy));
        aimRef.current = { scroll: 0, shift: shiftRef.current };
        userScrollRef.current = 0;
        scrolled();
      },
      { passive: true, signal: listening.signal }
    );
    return () => listening.abort();
  }, []);

  /** The row whose credits are open: the one playing, or stopped where it is. */
  const openRow = active !== null && (playing || stoppedHere) ? active : null;
  // Open credits wrap onto more lines than the row holds, so the row grows
  // downward around them and the rows below slide down to make room. Each row
  // gets the targets, and CSS eases them all on one curve: --grow, how much
  // taller it is (the open run's extra height, 0 when closed), and --lift, the
  // sum of the --grow of the rows above it. Nothing above moves and the row's
  // line (its top) stays where it is, so the list's own moves are untouched.
  //
  // A row closing because the hand took over fades and eases back. At a
  // handover nothing is seen of it: it happens while the names are gone.
  React.useLayoutEffect(() => {
    const rows = rowsRef.current;
    openUntilRef.current = openRow === null ? performance.now() + CLOSE_MS : Number.POSITIVE_INFINITY;
    const cell = openRow === null ? null : rows[openRow]?.querySelector<HTMLElement>(`.${styles.credits}`);
    const run = cell?.querySelector<HTMLElement>(`.${styles.creditsList}`);
    const place = (extra: number) => {
      let above = 0;
      for (const [i, row] of rows.entries()) {
        if (!row) continue;
        const grow = i === openRow ? extra : 0;
        row.style.setProperty("--grow", `${grow}px`);
        row.style.setProperty("--lift", `${above}px`);
        above += grow;
      }
    };
    const update = () => place(cell && run ? Math.max(0, run.offsetHeight - cell.offsetHeight) : 0);
    update();
    if (!run) return;
    const resized = new ResizeObserver(update);
    resized.observe(run);
    return () => resized.disconnect();
  }, [openRow]);

  const current = active === null ? null : projects[active];
  // Covers and their siblings are the same files the canvas already fetched as
  // textures, so the swap comes out of the browser cache rather than the network.
  const src = early ?? (current ? current.images[Math.min(shown, current.images.length - 1)] : (ambient?.src ?? null));

  // Nobody is driving: the slideshow, or a random picture coming up after the
  // cursor has left the list or the last project has played. Long crossfades.
  const slow = playing || (!current && ambient?.slow === true);

  return (
    <main
      ref={mainRef}
      tabIndex={-1}
      className={`${styles.page} ${styles.laptop} ${leaving ? styles.leaving : ""}`}
      style={{ "--rows": projects.length } as React.CSSProperties}
    >
      <div ref={innerRef} className={styles.inner}>
        {/* Idle only counts while a row is active: with none, there's no picture to
            clear. A slideshow playing counts at once, without the wait. */}
        <ul
          ref={listRef}
          className={`${styles.list} ${(idle || playing) && active !== null ? styles.idle : ""} ${passing === "out" ? styles.cardOut : passing === "in" ? styles.cardIn : ""}`}
        >
          {projects.map((project, index) => (
            <li key={`${project.id}-${index}`} style={{ "--i": index } as React.CSSProperties}>
              <button
                ref={(el) => {
                  rowsRef.current[index] = el;
                }}
                type="button"
                className={`${styles.row} ${active === index ? styles.active : ""}`}
                aria-pressed={active === index && playing}
                // Quiet while playing, and while stopped where it is, until the hand moves.
                data-quiet={active === index && (playing || stoppedHere) ? "" : undefined}
                onClick={(e) => onClick(e, index)}
                // Keyboard focus lands on the project, not a position in it:
                // there is no cursor to read, so it starts at the first image.
                // A click focuses the row too, and handles itself.
                onFocus={(e) => {
                  if (!e.currentTarget.matches(":focus-visible") || activeRef.current === index) return;
                  stopPlaying();
                  activate(index, 0);
                  byKeyRef.current = true;
                  setSpot({ pos: 0, transition: "none" });
                }}
                // Tabbed on to something off the list, the nav: no row is lit.
                onBlur={(e) => {
                  if (!byKeyRef.current || playRef.current !== null || pausedRef.current) return;
                  if (e.relatedTarget && !listRef.current?.contains(e.relatedTarget)) endHover();
                }}
              >
                <span className={styles.title}>{project.title}</span>
                <span className={`${styles.meta} ${styles.kind}`}>{project.kind}</span>
                <span className={`${styles.meta} ${styles.year}`}>{project.year}</span>
                {/* Open while the row plays, and while it's stopped where it is. */}
                <Credits credits={project.credits} open={openRow === index} />
                {active === index && <Playhead count={project.images.length} spots={spots} playing={playing} />}
              </button>
            </li>
          ))}
        </ul>
      </div>

      <div ref={roomElRef} className={styles.room} aria-hidden="true" />

      <div
        className={`${styles.preview} ${opened ? styles.previewOpened : ""} ${slow ? styles.previewPlaying : ""}`}
        aria-hidden="true"
      >
        <Crossfade src={src} playing={slow} />
      </div>
    </main>
  );
}

/**
 * The index on a phone: direction C of the Index Layouts canvas (the owner,
 * 7 Nov). The same list, one line a project: its name and year. A tap opens the
 * row in place: its kind and collaborators under its name, then a strip of all
 * its images, each at its own shape, swiped sideways by hand. Nothing moves by
 * itself (the owner: "let's not have it auto scroll"): no slideshow, no carrying
 * on to the next project, no scrolling the page to the row. While a row above
 * folds shut, the one just tapped keeps its place on screen, as far as the page
 * can scroll back to hold it there. The playhead on the open row's line follows
 * the swipe edge to edge, at the screen's left edge at the strip's start and its
 * right edge at the end: the triangle while the strip moves, the square once it
 * stops. A tap on the open row's line closes it. The laptop's version
 * needs a pointer (hover, scrubbing by cursor x, a centre line held while the
 * hand is still), so phones don't use it.
 */
function PhoneIndex({ leaving = false }: { leaving?: boolean }) {
  const [projects] = React.useState(listedProjects);
  const [open, setOpen] = React.useState<number | null>(null);
  /** The row folding shut as another opens or it's closed, drawn until it has folded. */
  const [closing, setClosing] = React.useState<number | null>(null);
  const mainRef = React.useRef<HTMLElement>(null);
  const rowsRef = React.useRef<(HTMLLIElement | null)[]>([]);
  const stripsRef = React.useRef<(HTMLDivElement | null)[]>([]);
  const playheadRef = React.useRef<HTMLSpanElement | null>(null);
  /** The open row's strip is moving: the playhead is the triangle. */
  const [moving, setMoving] = React.useState(false);
  const folding = React.useRef(0);
  const hold = React.useRef(0);
  const still = React.useRef(0);

  // Holds row `row` where it is on screen while a row above it folds shut, so
  // the page doesn't seem to scroll: only the rows opening and closing move.
  // Near the top there's less to scroll back, and the row rises by the rest. On
  // a phone on its side its pictures would open below the screen: the list
  // scrolls up as it unfolds, so they come into view. A touch or a wheel lets go.
  const holdStill = (row: number, still: boolean, follows: boolean) => {
    const main = mainRef.current;
    const el = rowsRef.current[row];
    if (!main || !el) return;
    cancelAnimationFrame(hold.current);
    let top = el.getBoundingClientRect().top;
    const start = performance.now();
    const frame = () => {
      if (still) main.scrollTop += el.getBoundingClientRect().top - top;
      const below = follows ? el.getBoundingClientRect().bottom - main.getBoundingClientRect().bottom - UNDER_STRIP_PX : 0;
      if (below > 0) {
        main.scrollTop += below;
        top -= below;
      }
      if (performance.now() - start < FOLD_MS + 100) hold.current = requestAnimationFrame(frame);
    };
    hold.current = requestAnimationFrame(frame);
  };

  // Folds a row shut, keeping it drawn until it has folded.
  const foldAway = (row: number) => {
    setClosing(row);
    window.clearTimeout(folding.current);
    folding.current = window.setTimeout(() => setClosing(null), FOLD_MS + 50);
  };

  const openRow = (row: number) => {
    const above = (open !== null && open < row) || (closing !== null && closing < row);
    const sideways = window.matchMedia(SIDEWAYS_PHONE).matches;
    if (above || sideways) holdStill(row, above, sideways);
    if (open !== null) foldAway(open);
    setOpen(row);
  };

  const closeRow = () => {
    if (open !== null) foldAway(open);
    setOpen(null);
  };

  React.useEffect(() => {
    const main = mainRef.current;
    const letGo = () => cancelAnimationFrame(hold.current);
    main?.addEventListener("touchstart", letGo, { passive: true });
    main?.addEventListener("wheel", letGo, { passive: true });
    return () => {
      main?.removeEventListener("touchstart", letGo);
      main?.removeEventListener("wheel", letGo);
      window.clearTimeout(folding.current);
      window.clearTimeout(still.current);
      cancelAnimationFrame(hold.current);
    };
  }, []);

  // The open row's strip scrolled: the playhead goes as far along the line,
  // as the triangle until the strip has been still for STILL_MS.
  const follow = (strip: HTMLElement) => {
    playheadRef.current?.style.setProperty("--along", String(alongOf(strip)));
    setMoving(true);
    window.clearTimeout(still.current);
    still.current = window.setTimeout(() => setMoving(false), STILL_MS);
  };

  return (
    <main
      ref={mainRef}
      className={`${styles.page} ${leaving ? styles.leaving : ""}`}
      style={{ "--rows": projects.length } as React.CSSProperties}
    >
      <ul className={`${styles.list} ${styles.phoneList}`}>
        {projects.map((project, row) => {
          const isOpen = open === row;
          return (
            <li
              key={`${project.id}-${row}`}
              ref={(el) => {
                rowsRef.current[row] = el;
              }}
              style={{ "--i": row } as React.CSSProperties}
            >
              <button
                type="button"
                className={styles.row}
                aria-expanded={isOpen}
                data-open={isOpen ? "" : undefined}
                data-quiet={isOpen ? "" : undefined}
                onClick={() => (isOpen ? closeRow() : openRow(row))}
              >
                <span className={styles.title}>{project.title}</span>
                <span className={`${styles.meta} ${styles.year}`}>{project.year}</span>
                {isOpen && (
                  <span
                    ref={(el) => {
                      playheadRef.current = el;
                      // A row opened again while it was folding shut keeps its strip as it was swiped.
                      const strip = stripsRef.current[row];
                      if (el && strip) el.style.setProperty("--along", String(alongOf(strip)));
                    }}
                    className={`${styles.playhead} ${moving ? styles.play : styles.stop}`}
                    aria-hidden="true"
                  />
                )}
              </button>
              <div className={styles.phoneOpen} data-open={isOpen ? "" : undefined}>
                <div className={styles.phoneFold}>
                  {(isOpen || closing === row) && (
                    <>
                      <div className={styles.phoneDetails}>
                        {project.kind && <span className={styles.phoneKind}>{project.kind}</span>}
                        {project.credits.map((credit, i) => (
                          // biome-ignore lint/suspicious/noArrayIndexKey: credits can repeat, and the list never reorders.
                          <React.Fragment key={i}>
                            <span className={styles.phoneRole}>{credit.role}</span>
                            <span className={styles.phoneName}>{credit.name}</span>
                          </React.Fragment>
                        ))}
                      </div>
                      <div
                        ref={(el) => {
                          stripsRef.current[row] = el;
                        }}
                        className={styles.phoneStrip}
                        onScroll={isOpen ? (e) => follow(e.currentTarget) : undefined}
                      >
                        {project.images.map((url, i) => (
                          <StripImage key={url} url={url} first={i < 4} />
                        ))}
                      </div>
                    </>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </main>
  );
}

/** How far a strip has been swiped, from 0 at its start to 1 at its end. */
function alongOf(strip: HTMLElement) {
  const room = strip.scrollWidth - strip.clientWidth;
  return room > 0 ? Math.min(1, Math.max(0, strip.scrollLeft / room)) : 0;
}

/**
 * One image in a phone's strip, at the strip's height and its own shape. Its
 * file is the 1000px canvas copy, or the 1500px one where the strip shows it
 * wider than the small one has pixels (a wide landscape on a 3x screen): the
 * browser picks by the image's width on screen. The first few, which show as
 * the row opens, load first. A video shows its still, and its looping preview
 * while it's on screen.
 */
function StripImage({ url, first }: { url: string; first: boolean }) {
  const r = ASPECTS.get(url) ?? 0.8;
  const small = `/${CANVAS_COPIES.get(url) ?? url}`;
  const style = { "--r": r } as React.CSSProperties;
  const preview = SMALL_PREVIEWS.get(url) ?? PREVIEWS.get(url);
  if (preview) return <StripVideo src={`/${preview}`} poster={small} style={style} />;
  // A copy's width in pixels: its long side, or less for an upright image.
  const across = (long: number) => Math.round(r >= 1 ? long : long * r);
  return (
    <img
      className={styles.phoneStripItem}
      style={style}
      src={small}
      srcSet={`${small} ${across(1000)}w, /${MID_COPIES.get(url) ?? url} ${across(1500)}w`}
      sizes={`${Math.round(STRIP_PX * r)}px`}
      alt=""
      decoding="async"
      fetchPriority={first ? "auto" : "low"}
    />
  );
}

/** A video in a phone's strip: its still, and its preview playing only while it's on screen. */
function StripVideo({ src, poster, style }: { src: string; poster: string; style: React.CSSProperties }) {
  const ref = React.useRef<HTMLVideoElement>(null);
  React.useEffect(() => {
    const video = ref.current;
    if (!video) return;
    const seen = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) video.play().catch(() => {});
        else video.pause();
      },
      { threshold: 0.5 }
    );
    seen.observe(video);
    return () => seen.disconnect();
  }, []);
  return (
    <video
      ref={ref}
      className={styles.phoneStripItem}
      style={style}
      src={src}
      poster={poster}
      muted
      loop
      playsInline
      preload="none"
    />
  );
}

/**
 * True once there has been no pointer movement, click, wheel or key for `ms`;
 * false again on the next one. Each event restarts the countdown, so a still
 * hand reads as idle even mid-slideshow.
 */
function useIdle(ms: number) {
  const [idle, setIdle] = React.useState(false);
  React.useEffect(() => {
    const listening = new AbortController();
    let timer = window.setTimeout(() => setIdle(true), ms);
    const wake = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setIdle(true), ms);
      setIdle(false);
    };
    for (const type of ["pointermove", "pointerdown", "wheel", "keydown"]) {
      window.addEventListener(type, wake, { passive: true, signal: listening.signal });
    }
    return () => {
      listening.abort();
      window.clearTimeout(timer);
    };
  }, [ms]);
  return idle;
}

/** The playhead's spot, and whoever draws it (Playhead). */
function createSpots() {
  let spot: Spot = { pos: 0.5, transition: "none" };
  const drawing = new Set<(spot: Spot) => void>();
  let from = spot.pos;
  let since = 0;
  /** Where a glide has got to by now. */
  const at = () => {
    const ms = Number.parseFloat(spot.transition);
    return ms > 0 ? from + (spot.pos - from) * Math.min(1, (performance.now() - since) / ms) : spot.pos;
  };
  return {
    now: () => spot,
    at,
    set: (next: Spot) => {
      from = at();
      since = performance.now();
      spot = next;
      for (const draw of drawing) draw(next);
    },
    draw: (draw: (spot: Spot) => void) => {
      drawing.add(draw);
      return () => {
        drawing.delete(draw);
      };
    },
  };
}

/**
 * The playhead on the row's line: a square at the cursor while stopped, a
 * triangle running across the row while playing.
 */
function Playhead({ count, spots, playing }: { count: number; spots: ReturnType<typeof createSpots>; playing: boolean }) {
  const [spot, setSpot] = React.useState(spots.now);
  React.useLayoutEffect(() => {
    setSpot(spots.now()); // whatever changed between drawing and now
    return spots.draw(setSpot);
  }, [spots]);
  return (
    <span
      className={`${styles.playhead} ${playing ? styles.play : styles.stop}`}
      style={{
        left: `${(spot.pos / count) * 100}%`,
        transition: spot.transition === "none" ? "none" : `left ${spot.transition}`,
      }}
      aria-hidden="true"
    />
  );
}

/**
 * A row's credits. Closed, on one line: as many whole names as fit the column,
 * then a count of the rest ("+2"). A name is never cut short: when not even the
 * first fits, the line is just the count of them all ("+3"). Open, one credit a
 * line, the role at the column's left and the name at its right, hanging from
 * the row: the first credit where the closed line was, the rest below it, over
 * the rows below. After a credits block the owner shared (26 Oct), with the
 * sides swapped.
 *
 * What fits is measured, not guessed: a hidden copy of each candidate line (the
 * count alone, the first name, the first two, ...) is laid out in the row's own
 * type, and the longest that fits the column wins. Measured again when the
 * column changes width and once the typeface has loaded.
 */
function Credits({ credits, open }: { credits: Credit[]; open: boolean }) {
  const names = credits.map((credit) => credit.name);
  const cellRef = React.useRef<HTMLSpanElement>(null);
  const measureRef = React.useRef<HTMLSpanElement>(null);
  const [fit, setFit] = React.useState(names.length);

  React.useLayoutEffect(() => {
    const cell = cellRef.current;
    const measure = measureRef.current;
    if (!cell || !measure) return;
    const update = () => {
      const room = cell.clientWidth;
      // lines[k] shows the first k names; lines[0] is the count alone.
      const lines = [...measure.children].map((line) => line.getBoundingClientRect().width);
      let k = lines.length - 1;
      while (k > 0 && lines[k] > room) k -= 1;
      setFit(k);
    };
    update();
    const resized = new ResizeObserver(update);
    resized.observe(cell);
    let live = true;
    document.fonts.ready.then(() => {
      if (live) update();
    });
    return () => {
      live = false;
      resized.disconnect();
    };
  }, [names]);

  if (names.length === 0) return <span />;
  const line = (k: number) => (
    <>
      {k > 0 && <span className={styles.creditsNames}>{names.slice(0, k).join(", ")}</span>}
      {k < names.length && <span className={styles.creditsMore}>+{names.length - k}</span>}
    </>
  );
  return (
    <span ref={cellRef} className={styles.credits} data-open={open ? "" : undefined}>
      <span className={styles.creditsLine} aria-hidden={open}>
        {line(fit)}
      </span>
      <span className={styles.creditsList} aria-hidden={!open}>
        {credits.map((credit, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: credits can repeat, and the list never reorders.
          <React.Fragment key={i}>
            <span className={styles.creditRole}>{credit.role}</span>
            <span className={`${styles.creditName} ${/[^\s-]{15}/.test(credit.name) ? styles.longWord : ""}`}>{credit.name}</span>
          </React.Fragment>
        ))}
      </span>
      <span ref={measureRef} className={styles.creditsMeasure} aria-hidden="true">
        {Array.from({ length: names.length + 1 }, (_, k) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: one line per count of names, in order.
          <span key={k} className={styles.creditsLine}>
            {line(k)}
          </span>
        ))}
      </span>
    </span>
  );
}

type Layer = {
  id: number;
  src: string;
  /** Not arrived yet: drawn at no opacity, over the picture still showing. */
  waiting: boolean;
  /** When it started fading out, or null while it's the picture showing. */
  left: number | null;
};

/** The waiting layer is in: it fades up over the ones showing, which leave. */
const letIn = (id: number) => (prev: Layer[]) =>
  prev.some((layer) => layer.id === id && layer.waiting)
    ? prev.map((layer) =>
        layer.id === id ? { ...layer, waiting: false } : layer.left === null ? { ...layer, left: performance.now() } : layer
      )
    : prev;
const drop = (id: number) => (prev: Layer[]) => prev.filter((layer) => layer.id !== id);

/** How long a video is up before its loop is fetched: one the cursor only passes keeps its still, the loop's first frame. */
const LOOP_AFTER_MS = 150;

/**
 * A video's looping preview, over its still (the poster). Fetched once it has
 * been up a moment, and given up as it goes: crossing PR-01's row used to
 * download every one of its 29 loops to the end (26 Dec).
 */
function LoopLayer({
  ref,
  src,
  leaving,
  stay,
  ...props
}: React.VideoHTMLAttributes<HTMLVideoElement> & {
  ref: (el: HTMLElement | null) => void;
  src: string;
  leaving: boolean;
  /** How long the slideshow gives it: up to the cut it moves on at (stayOf). */
  stay: number;
}) {
  const own = React.useRef<HTMLVideoElement>(null);
  // Gone again before that: it fades out as its still.
  React.useEffect(() => {
    const video = own.current;
    if (!video || leaving) return;
    const timer = window.setTimeout(() => {
      video.src = src;
      video.play().catch(() => {});
    }, LOOP_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [src, leaving]);
  // Fading out, it holds the last picture of its shot: the loop started a
  // moment after it came up, so its cut fell inside the fade.
  React.useEffect(() => {
    const video = own.current;
    if (!video || !leaving) return;
    const left = stay - FILM_HOLD_MS - video.currentTime * 1000;
    if (left < 0) return;
    const timer = window.setTimeout(() => video.pause(), left);
    return () => window.clearTimeout(timer);
  }, [leaving, stay]);
  React.useEffect(() => {
    const video = own.current;
    return () => {
      if (!video?.src) return;
      video.pause();
      video.removeAttribute("src");
      video.load();
    };
  }, []);
  return (
    <video
      ref={(el) => {
        own.current = el;
        ref(el);
      }}
      {...props}
      muted
      loop
      playsInline
      preload="auto"
    />
  );
}

/**
 * Image changes crossfade, after Estudio Além (estudioalem.com), whose loop is
 * Swiper's `fade` effect: images stacked in one place, the incoming fading in
 * over the outgoing. The timing lives in CSS. While playing it's a long 2s
 * crossfade that keeps the double exposure — the owner tried a cleaner dissolve
 * and preferred this to the lift towards white it caused. While scrubbing it's a
 * quick dissolve that keeps up with the cursor.
 *
 * A picture that hasn't arrived yet waits, unseen, and the one before it stays
 * up until it has (24 Dec): the fades used to start at once, so on a slow
 * connection the old picture faded out to an empty page. One already loaded
 * starts its fade straight away, as it always did. One that can't be loaded is
 * skipped: the picture before it stays.
 */
function Crossfade({ src, playing }: { src: string | null; playing: boolean }) {
  const [layers, setLayers] = React.useState<Layer[]>([]);
  const nextId = React.useRef(0);
  const elsRef = React.useRef(new Map<number, HTMLElement>());

  React.useLayoutEffect(() => {
    setLayers((prev) => {
      // Only the latest picture asked for may wait.
      const seen = prev.some((layer) => layer.waiting) ? prev.filter((layer) => !layer.waiting) : prev;
      const top = seen.at(-1);
      if (src ? top?.left === null && top.src === src : seen.every((layer) => layer.left !== null)) return seen;
      if (!src) return seen.map((layer) => (layer.left === null ? { ...layer, left: performance.now() } : layer));
      nextId.current += 1;
      return [...seen, { id: nextId.current, src, waiting: true, left: null }].slice(-MAX_LAYERS);
    });
  }, [src]);

  // The waiting layer goes in once its picture is here: before this frame is
  // drawn if it's already loaded, otherwise when it has arrived and is decoded.
  const waiting = layers.find((layer) => layer.waiting);
  const waitingId = waiting?.id;
  const waitingSrc = waiting?.src;
  React.useLayoutEffect(() => {
    if (waitingId === undefined || waitingSrc === undefined) return;
    const el = elsRef.current.get(waitingId);
    // A video waits for its still, which stands in until its first frame.
    let img = el as HTMLImageElement;
    if (!(el instanceof HTMLImageElement)) {
      img = new Image();
      img.src = fileFor(waitingSrc);
    }
    if (img.complete && img.naturalWidth > 0) {
      void el?.offsetWidth; // drawn at nothing first, so it has something to fade up from
      setLayers(letIn(waitingId));
      return;
    }
    let live = true;
    const arrived = timeArrival(fileFor(waitingSrc));
    img.decode().then(
      () => {
        if (!live) return;
        arrived();
        setLayers(letIn(waitingId));
      },
      () => live && setLayers(drop(waitingId))
    );
    return () => {
      live = false;
    };
  }, [waitingId, waitingSrc]);

  // transitionend doesn't fire for a layer that was still invisible when it
  // started leaving (nothing to fade), so sweep anything left fading out.
  React.useEffect(() => {
    const first = Math.min(...layers.map((layer) => layer.left ?? Number.POSITIVE_INFINITY));
    if (first === Number.POSITIVE_INFINITY) return;
    const gone = (layer: Layer) => layer.left !== null && performance.now() - layer.left >= FADE_CLEANUP_MS;
    const sweep = window.setTimeout(
      () => setLayers((prev) => prev.filter((layer) => !gone(layer))),
      Math.max(0, first + FADE_CLEANUP_MS - performance.now()) + 1
    );
    return () => window.clearTimeout(sweep);
  }, [layers]);

  // A slideshow fades its outgoing images over 2s. Stopped mid-fade, they would
  // linger for up to two seconds under the image the cursor brings back,
  // flashing an in-between image through and around it. So once playing stops,
  // any outgoing fade with longer than the scrub's to run is cut short: from
  // wherever it is to nothing in SCRUB_FADE_MS, falling fast.
  React.useEffect(() => {
    if (playing) return;
    for (const layer of layers) {
      const el = elsRef.current.get(layer.id);
      if (layer.left === null || !el) continue;
      for (const fade of el.getAnimations()) {
        if (!(fade instanceof CSSTransition)) continue;
        const end = Number(fade.effect?.getComputedTiming().endTime ?? 0);
        const left = (end - Number(fade.currentTime ?? 0)) / fade.playbackRate;
        if (left <= SCRUB_FADE_MS) continue;
        const from = getComputedStyle(el).opacity;
        fade.cancel();
        el.animate([{ opacity: from }, { opacity: 0 }], { duration: SCRUB_FADE_MS, easing: "ease-out" }).onfinish = () =>
          setLayers(drop(layer.id));
      }
    }
  }, [playing, layers]);

  return layers.map((layer) => {
    const props = {
      ref: (el: HTMLElement | null) => {
        if (el) elsRef.current.set(layer.id, el);
        else elsRef.current.delete(layer.id);
      },
      className: `${styles.previewImg} ${layer.waiting ? styles.previewWaiting : ""} ${layer.left !== null ? styles.previewLeaving : ""}`,
      style: { "--r": ASPECTS.get(layer.src) ?? 0.8 } as React.CSSProperties,
      onTransitionEnd: (e: React.TransitionEvent) => {
        if (layer.left !== null && e.propertyName === "opacity") setLayers(drop(layer.id));
      },
    };
    // A video plays its looping preview where its still would show, the still
    // standing in until the preview's first frame arrives.
    const preview = PREVIEWS.get(layer.src);
    return preview ? (
      <LoopLayer
        key={layer.id}
        {...props}
        src={`/${preview}`}
        poster={fileFor(layer.src)}
        leaving={layer.left !== null}
        stay={stayOf(layer.src)}
      />
    ) : (
      <img key={layer.id} {...props} src={fileFor(layer.src)} alt="" decoding="async" />
    );
  });
}
