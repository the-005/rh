/**
 * Time for motion, counted in whole frames of the screen (20 Dec, the owner:
 * the gallery "doesn't feel smooth anymore").
 *
 * The screen shows frames on an exact beat: on the owner's 120Hz laptop the
 * display timer sat within 0.6ms of an 8.333ms grid for three seconds, each
 * long interval followed by a short one. The times a frame is handed (the
 * rAF timestamp) wander up to ±1ms around that beat, so motion timed by them
 * stepped up to ~12% unevenly from one frame to the next, and motion counted
 * in frames, a fixed step each, stood still for a frame and lost the distance
 * whenever the browser dropped one (a frame or two a second at 120Hz, even on
 * an empty page). Here each frame counts as the screen frames it spanned, one
 * as a rule and two or more after a dropped one, each the screen's own length:
 * the median of the last few.
 */

/** The screen's frame length, as the clocks last saw it; shared, so a loop that starts fresh begins with it. */
let screenFrameMs = 1000 / 60;

/** Longest a single frame counts for, as after a pause or a stall: motion runs late rather than leaping. */
const MAX_FRAME_MS = 50;

export type FrameClock = {
  /** This frame's length in ms, in whole screen frames (one screen frame on a loop's first). Call once a frame with its timestamp. */
  next: (now: number) => number;
  /** Forget the last frame, for a loop that stops and will start again later. */
  reset: () => void;
};

export function frameClock(): FrameClock {
  const recent: number[] = [];
  let last = 0;
  return {
    next(now) {
      const raw = last ? Math.min(now - last, MAX_FRAME_MS) : 0;
      last = now;
      if (raw >= 2) {
        recent.push(raw);
        if (recent.length > 15) recent.shift();
        screenFrameMs = [...recent].sort((a, b) => a - b)[recent.length >> 1];
      }
      return Math.max(1, Math.round(raw / screenFrameMs)) * screenFrameMs;
    },
    reset() {
      last = 0;
    },
  };
}
