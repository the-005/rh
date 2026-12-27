import * as React from "react";
import type { MediaItem } from "~/src/infinite-canvas/types";
import styles from "./style.module.css";
import { type HomePicture, type LentPicture, lendPicture } from "./transition-origin";

/**
 * Videos in the project strip, as approved in the Strip Video Bench (2 Nov,
 * https://claude.ai/artifact/9sSRfagsPJyATJoHNjHTR9), now that storage hosts
 * them (4 Nov).
 *
 * Each video rests as its still (its loop's first frame, the slot's <img>, so the
 * arrival, zoom, upgrades and exit treat it like any picture), with the video
 * over it. The video taking up most of the screen plays, muted and looping;
 * the next one down the strip loads its first seconds; the rest load nothing.
 * Clicking a video centres it, fits it to the screen if it's wider, plays it
 * and shows its controls (Play, the line with its playhead, Unmute), drawn
 * light and blended like the counter; they fade a moment after the last touch.
 * Scrolling away from a fitted video puts it back, and mutes it.
 */

/** On a phone the video nearest the middle of the screen plays (the owner, 26
 *  Dec), not the image that takes up most of it: a landscape video is shorter
 *  than its neighbours there, and 10 of PR-01's 29 never played by themselves. */
export const PHONE =
  window.matchMedia("(pointer: coarse)").matches && Math.min(window.screen.width, window.screen.height) < 600;
/** Another one has to be this much nearer to take over: halfway between two, it stays with the one that plays. */
const NEARER_PX = 24;

/** The video nearest the middle of the screen, of those on it: `was` the one so
 *  far. At either end of the strip its end video, which can't come nearer. */
export function nearestVideo(
  items: MediaItem[],
  { starts, lengths, mainLen, maxScroll }: { starts: number[]; lengths: number[]; mainLen: number; maxScroll: number },
  pos: number,
  was: number | null
): number | null {
  const last = items.length - 1;
  if (pos <= 1 && items[0]?.type === "video") return 0;
  if (maxScroll > 0 && pos >= maxScroll - 1 && items[last]?.type === "video") return last;
  const middle = pos + mainLen / 2;
  let best: number | null = null;
  let least = Number.POSITIVE_INFINITY;
  items.forEach((item, k) => {
    const from = starts[k];
    const to = from + lengths[k];
    if (item.type !== "video" || to <= pos || from >= pos + mainLen) return;
    // How far the middle is from it: nothing while it's over the middle.
    const off = Math.max(0, from - middle, middle - to) - (k === was ? NEARER_PX : 0);
    if (off < least) {
      least = off;
      best = k;
    }
  });
  return best;
}

const UI_IDLE_MS = 1200; // the controls fade this long after the last click or touch of them
export const UNFIT_PX = 40; // scrolling this far from a fitted video puts it back in the strip
const MARGIN = 18; // the controls keep this far from the screen's edges

// Taking over from the loop as it plays, where the film comes late: the film is sent this far
// ahead of it and set off as the loop gets there, then runs a little faster or
// slower, unseen, until the two are this close.
const AHEAD_S = 0.4;
const AHEAD_MOST_S = 1.6;
const TOGETHER_S = 0.02;
const LOST_S = 0.35;
/** After this long it takes over where it is. */
const CHASE_MOST_MS = 4000;
/** Frames both are drawn, so the one below never shows through a gap. */
const OVERLAP_FRAMES = 3;

/** Only when it changes: written anew every frame, the word under the pointer
 *  was another one by the time it was let go, and Safari takes that for no click. */
const say = (el: HTMLElement | null, word: string) => {
  if (el && el.textContent !== word) el.textContent = word;
};
const frames = (n: number, then: () => void) => {
  requestAnimationFrame(() => (n > 1 ? frames(n - 1, then) : then()));
};
/** Moves a video that stands still; `then` once it has the frame there. */
function seek(v: HTMLVideoElement, at: number, then?: () => void) {
  const go = () => {
    if (then) v.addEventListener("seeked", then, { once: true });
    v.currentTime = at;
  };
  if (v.readyState >= 1) go();
  else v.addEventListener("loadedmetadata", go, { once: true });
}
/** The frame a video is on, as a picture no larger than it's shown. */
function frameOf(v: HTMLVideoElement, across = Number.POSITIVE_INFINITY) {
  const c = document.createElement("canvas");
  const scale = Math.min(1, across / v.videoWidth);
  c.width = Math.round(v.videoWidth * scale);
  c.height = Math.round(v.videoHeight * scale);
  c.getContext("2d")?.drawImage(v, 0, 0, c.width, c.height);
  return c;
}

type Options = {
  items: MediaItem[];
  current: number;
  // On a phone, the video nearest the middle (nearestVideo).
  nearest: number | null;
  // In the strip, not arriving or leaving.
  active: boolean;
  // Scrolls the strip to centre slot k, returning the scroll position it heads for.
  centre: (k: number) => number;
};

export function useStripVideos({ items, current, nearest, active, centre }: Options) {
  const els = React.useRef<(HTMLVideoElement | null)[]>([]);
  const loaded = React.useRef(new Set<number>());
  const userPaused = React.useRef(new Set<number>());
  const fit = React.useRef<{ k: number; pos: number; centring: boolean } | null>(null);
  const [fitted, setFitted] = React.useState<number | null>(null);
  // The video the controls belong to, and whether they're showing.
  const [uiFor, setUiFor] = React.useState<number | null>(null);
  const [uiOn, setUiOn] = React.useState(false);
  const idle = React.useRef(0);
  const seeking = React.useRef(false);
  // The clicked video on its way in, until its film shows.
  const carry = React.useRef<{ lent: LentPicture; pic: HTMLCanvasElement | null; landed: boolean; full: boolean; stop: () => void } | null>(null);
  // Which video plays is worked out again.
  const [, choose] = React.useReducer((n: number) => n + 1, 0);
  // Closing: what plays from here on is settled (quiet).
  const closing = React.useRef(false);
  const vui = React.useRef<HTMLFieldSetElement>(null);
  const head = React.useRef<HTMLSpanElement>(null);
  const playButton = React.useRef<HTMLButtonElement>(null);
  const muteButton = React.useRef<HTMLButtonElement>(null);
  const track = React.useRef<HTMLDivElement>(null);

  const load = (k: number, preload: "auto" | "metadata") => {
    const v = els.current[k];
    const src = items[k]?.video;
    if (!v || !src) return;
    v.preload = preload;
    if (!loaded.current.has(k)) {
      v.src = `/${src}`;
      loaded.current.add(k);
    }
  };

  const unfit = () => {
    const f = fit.current;
    if (!f) return;
    const v = els.current[f.k];
    if (v) v.muted = true;
    fit.current = null;
    setFitted(null);
  };

  // Which video plays, which one loads ahead, and the rest wait.
  React.useEffect(() => {
    const f = fit.current;
    if (closing.current) return;
    const playing = !active ? null : f ? f.k : PHONE ? nearest : items[current]?.type === "video" ? current : null;
    const next = active ? items.findIndex((item, k) => k > Math.max(current, playing ?? 0) && item.type === "video") : -1;
    items.forEach((item, k) => {
      if (item.type !== "video") return;
      const v = els.current[k];
      if (!v) return;
      // Its film isn't up yet: arrive sees to it.
      if (k === 0 && carry.current) {
        carry.current.full ||= active;
        return;
      }
      if (k === playing) {
        load(k, "auto");
        if (v.paused && !userPaused.current.has(k)) v.play().catch(() => {});
      } else {
        if (k === next) load(k, "metadata");
        if (!v.paused) v.pause();
        v.muted = true; // scrolling away mutes it
        userPaused.current.delete(k);
      }
    });
  });

  const showUI = (k: number) => {
    setUiFor(k);
    setUiOn(true);
    window.clearTimeout(idle.current);
    idle.current = window.setTimeout(() => {
      if (!seeking.current) setUiOn(false);
    }, UI_IDLE_MS);
  };

  const fitVideo = (k: number) => {
    const pos = centre(k);
    fit.current = { k, pos, centring: true };
    setFitted(k);
    load(k, "auto");
    const v = els.current[k];
    // The clicked one may still be waiting for its film, its loop playing on (arrive).
    if (v && !(k === 0 && carry.current)) {
      v.classList.add(styles.videoOn);
      if (v.paused) v.play().catch(() => {});
    }
    userPaused.current.delete(k);
    showUI(k);
  };

  const togglePlay = (k: number) => {
    const v = els.current[k];
    if (!v) return;
    if (k !== current && fitted !== k) {
      fitVideo(k);
      return;
    }
    load(k, "auto");
    if (v.paused) {
      v.play().catch(() => {});
      userPaused.current.delete(k);
    } else {
      v.pause();
      userPaused.current.add(k);
    }
    showUI(k);
  };

  /** A click (not a drag) on slot k. */
  const click = (k: number) => {
    if (items[k]?.type !== "video" || !active) return;
    if (fitted !== k) {
      fitVideo(k);
      return;
    }
    // The press stopped the strip: clicked again on its way to the middle, it goes on there.
    if (fit.current) Object.assign(fit.current, { pos: centre(k), centring: true });
    togglePlay(k);
  };

  /** The fitted video, where the strip stands for it: that's the one you're on,
   *  even if a neighbour takes up more of the screen (on a phone a landscape
   *  video is shorter than what's above and below it). */
  const heldAt = (pos: number) => {
    const f = fit.current;
    return f && Math.abs(pos - f.pos) <= UNFIT_PX ? f.k : null;
  };

  /** The window was resized or the phone turned: a fitted video stays in the
   *  middle, at `pos` of the strip as it's laid out now. */
  const moved = (pos: number) => {
    if (fit.current) Object.assign(fit.current, { pos, centring: false });
  };

  /** Each time the strip moves: a centring that has arrived ends, and moving
   *  away from a fitted video puts it back. */
  const scrolled = (pos: number, arrived: boolean) => {
    const f = fit.current;
    if (!f) return;
    if (f.centring) {
      if (!arrived) return;
      // Where it came to rest may be somewhere else: scrolled or dragged on its way.
      f.centring = false;
    }
    if (Math.abs(pos - f.pos) > UNFIT_PX) unfit();
  };

  // The film shows: from the clicked picture to it without a fade, the same moment.
  const show = (v: HTMLVideoElement) => {
    v.style.transition = "none";
    v.classList.add(styles.videoOn);
    frames(OVERLAP_FRAMES, () => {
      v.style.transition = "";
      dropCarry();
      lendPicture(null);
      choose();
    });
  };

  /**
   * The clicked video on its way in: it stands still on the frame that was
   * clicked, through the flight, the wave and the zoom, and its film plays on
   * from there at full size, as the videos of the strip do. `lent` is its loop,
   * paused on that frame; without it, its still was clicked, the loop's first.
   * Where the film isn't there by then, on a slow connection, the loop plays on
   * from the frame instead and the film takes over from it unseen.
   */
  const arrive = (lent: LentPicture | null) => {
    const v = els.current[0];
    const item = items[0];
    if (!v || !item) return;
    load(0, "auto");
    if (!lent) {
      seek(v, item.pieces?.[0]?.s ?? 0);
      return;
    }
    let raf = 0;
    const c = {
      lent,
      pic: null as HTMLCanvasElement | null,
      landed: false,
      full: false,
      stop: () => {
        cancelAnimationFrame(raf);
        v.playbackRate = 1;
      },
    };
    carry.current = c;
    let done = false;
    const takeOver = () => {
      if (done || carry.current !== c || !c.landed) return;
      done = true;
      c.stop();
      show(v);
    };
    let ahead = AHEAD_S;
    let due = 0;
    let since = 0;
    const aim = () => {
      v.pause();
      v.playbackRate = 1;
      due = performance.now() + ahead * 1000;
      seek(v, lent.at(ahead));
    };
    const chase = (now: number) => {
      if (done) return;
      raf = requestAnimationFrame(chase);
      since ||= now;
      // The frame in the strip follows the loop. (Not the loop itself: put into
      // the page, Safari sets it back to its beginning.)
      if (c.pic && picture instanceof HTMLVideoElement) c.pic.getContext("2d")?.drawImage(picture, 0, 0, c.pic.width, c.pic.height);
      if (!due) return aim();
      if (v.paused) {
        if (performance.now() < due - 30) return;
        if (!v.seeking && v.readyState >= 3 && performance.now() < due + 80) {
          v.play().catch(() => {});
          return;
        }
        // Not there in time: further ahead.
        if (performance.now() < due + 80) return;
        ahead = Math.min(AHEAD_MOST_S, ahead * 1.6);
        return aim();
      }
      if (v.readyState < 3) return;
      const off = v.currentTime - lent.at();
      if (Math.abs(off) <= TOGETHER_S || now - since > CHASE_MOST_MS) {
        v.playbackRate = 1;
        takeOver();
      } else if (Math.abs(off) > LOST_S) aim();
      else v.playbackRate = Math.min(1.5, Math.max(0.5, 1 - off * 4));
    };
    const { picture } = lent;
    let there = false;
    seek(v, lent.at(), () => {
      there = true;
    });
    const wait = () => {
      if (done) return;
      raf = requestAnimationFrame(wait);
      if (!c.landed) return;
      if (there && v.readyState >= 2) takeOver();
      else if (c.full && picture instanceof HTMLVideoElement) {
        cancelAnimationFrame(raf);
        picture.play().catch(() => {});
        raf = requestAnimationFrame(chase);
      }
    };
    raf = requestAnimationFrame(wait);
  };

  /** The page takes over from the gallery's image: what was clicked is up in the strip too. */
  const landed = () => {
    const c = carry.current;
    const v = els.current[0];
    if (!v || !c || c.landed) return;
    c.landed = true;
    // The frame it's on, which the film, or the loop, covers in its turn.
    const pic = c.lent.picture instanceof HTMLVideoElement ? frameOf(c.lent.picture) : c.lent.picture;
    pic.className = `${styles.video} ${styles.videoOn}`;
    pic.style.transition = "none";
    v.before(pic);
    c.pic = pic;
  };

  const dropCarry = () => {
    const c = carry.current;
    if (!c) return;
    carry.current = null;
    c.stop();
    c.pic?.remove();
  };

  /** Turned back before it landed: the gallery's image has it again. */
  const turnBack = () => {
    dropCarry();
    quiet();
  };

  /** Closing: every video stops, at once without sound, and stays as it is on screen. */
  const quiet = () => {
    closing.current = true;
    for (const v of els.current) {
      if (!v) continue;
      v.muted = true;
      v.pause();
    }
    setUiOn(false);
  };

  /**
   * Closing on slot k: every video stops, and all sound. What the one there goes
   * home as: the frame it's on. Null for an image, or when its still is all
   * that shows. `leave` takes it off the page.
   */
  const goHome = (k: number): (Omit<HomePicture, "key"> & { rect: () => DOMRect; leave: () => void }) | { leave: () => void } | null => {
    quiet();
    const v = els.current[k];
    if (!v || items[k]?.type !== "video") return null;
    // Its film isn't up yet: the loop it came with goes back.
    if (k === 0 && carry.current) {
      const { picture } = carry.current.lent;
      if (picture instanceof HTMLVideoElement) picture.pause();
      return { leave: dropCarry };
    }
    if (!v.classList.contains(styles.videoOn) || v.readyState < 2) return null;
    const rect = () => v.getBoundingClientRect();
    const leave = () => {
      v.style.transition = "none";
      v.style.opacity = "0";
    };
    const picture = frameOf(v, rect().width * (window.devicePixelRatio || 1));
    return { item: items[k], picture, at: v.currentTime, rect, leave };
  };

  // Each frame while there are controls: lay them across the video's visible
  // part and move the playhead.
  React.useEffect(() => {
    if (uiFor === null) return;
    let frame = 0;
    const tick = () => {
      const v = els.current[uiFor];
      const box = vui.current;
      if (v && box) {
        const r = v.getBoundingClientRect();
        const left = Math.max(r.left + MARGIN, MARGIN);
        const right = Math.min(r.right - MARGIN, window.innerWidth - MARGIN);
        box.style.left = `${left}px`;
        box.style.width = `${Math.max(0, right - left)}px`;
        const playing = !v.paused;
        say(playButton.current, playing ? "Pause" : "Play");
        say(muteButton.current, v.muted ? "Unmute" : "Mute");
        if (head.current) {
          head.current.className = `${styles.head} ${playing ? styles.headPlaying : styles.headStopped}`;
          head.current.style.left = `${v.duration ? (v.currentTime / v.duration) * 100 : 0}%`;
        }
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [uiFor]);

  React.useEffect(() => () => window.clearTimeout(idle.current), []);

  const seekTo = (clientX: number) => {
    if (uiFor === null) return;
    const v = els.current[uiFor];
    const t = track.current;
    if (!v || !t || !v.duration) return;
    const r = t.getBoundingClientRect();
    v.currentTime = Math.min(1, Math.max(0, (clientX - r.left) / r.width)) * v.duration;
  };

  const letGo = () => {
    seeking.current = false;
    if (uiFor !== null) showUI(uiFor);
  };

  const controls = (
    <fieldset
      ref={vui}
      data-vui
      className={`${styles.vui} ${uiOn && active ? styles.vuiOn : ""}`}
      aria-label="Video controls"
      onPointerMove={() => uiFor !== null && showUI(uiFor)}
    >
      <button type="button" ref={playButton} onClick={() => uiFor !== null && togglePlay(uiFor)}>
        Play
      </button>
      <div
        ref={track}
        className={styles.track}
        onPointerDown={(e) => {
          seeking.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          seekTo(e.clientX);
        }}
        onPointerMove={(e) => seeking.current && seekTo(e.clientX)}
        onPointerUp={letGo}
        // Taken over by the system (a call, a gesture): the line stayed in hand.
        onPointerCancel={letGo}
      >
        <span ref={head} className={`${styles.head} ${styles.headStopped}`} />
      </div>
      <button
        type="button"
        ref={muteButton}
        onClick={() => {
          if (uiFor === null) return;
          if (uiFor !== current && fitted !== uiFor) fitVideo(uiFor);
          const v = els.current[uiFor];
          if (v) v.muted = !v.muted;
          showUI(uiFor);
        }}
      >
        Unmute
      </button>
    </fieldset>
  );

  return {
    refFor: (k: number) => (el: HTMLVideoElement | null) => {
      els.current[k] = el;
    },
    /** It runs: over its still from here on, unless it's still finding its place (arrive). */
    playing: (k: number) => {
      if (k !== 0 || !carry.current) els.current[k]?.classList.add(styles.videoOn);
    },
    fitted,
    click,
    scrolled,
    heldAt,
    moved,
    arrive,
    landed,
    dropCarry,
    turnBack,
    quiet,
    goHome,
    controls,
  };
}
