/**
 * The wheel and the trackpad, as a speed through depth (23 Dec, a night on how
 * scrolling feels; the owner: "between quick start, soft stop, and the same
 * feel without the stutter").
 *
 * Until then each pixel added to a speed that was cut off at the top, so
 * nearly every swipe ran at full speed: a gentle one reached 91% of a hard
 * one's, 3, 8 and 20 pixels an event all came to the same, and it took a
 * quarter second to get there. Now how fast the fingers move sets the speed,
 * levelling off toward WHEEL_TOP; the gallery gets up to it at a steady push,
 * and as the fingers (or the trackpad's own glide) slow, it eases down and
 * comes to rest instead of creeping.
 *
 * The fingers' pace is read by time: the pixels of the last few events over
 * the time they took. Added up as they landed, they wobbled: events and frames
 * keep different beats, so one frame got three and the next one. It also makes
 * a mouse wheel's clicks, far apart, run as one speed.
 */

import {
  WHEEL_CURVE,
  WHEEL_GLIDE_MS,
  WHEEL_HALF,
  WHEEL_HAND_MS,
  WHEEL_NEAR_MS,
  WHEEL_PUSH,
  WHEEL_SETTLE,
  WHEEL_TOP,
  WHEEL_WINDOW_MS,
} from "./constants";

/** Still for this long, or turned back: the next event starts a new movement… */
const PAUSE_MS = 400;
/** …whose first event took about this long, as a trackpad's do… */
const FIRST_MS = 8;
/** …or, for a mouse wheel's click (at least this many pixels at once), this long. */
const CLICK_PX = 30;
const CLICK_MS = 110;
/** With no new event the pace holds this long at least, and this many times the last gap, before it counts as stopped. */
const HOLD_MS = 22;
const HOLD_GAPS = 1.35;

export type WheelFlow = {
  /** The wheel moved this many pixels, at this time (the event's own). */
  add: (px: number, at: number) => void;
  /** The speed for this frame, `dt` milliseconds after the last, in depth units a millisecond. */
  step: (dt: number, now: number) => number;
  /** Stop at once (a project opens, a finger touches the screen). */
  stop: () => void;
};

export function wheelFlow(): WheelFlow {
  /** The last few events; the first only marks when the second began. */
  let recent: { at: number; px: number }[] = [];
  /** The fingers' pace over them, in pixels a millisecond, and until when it holds. */
  let pace = 0;
  let holds = 0;
  /** The pace, evened out. */
  let hand = 0;
  let speed = 0;
  return {
    add(px, at) {
      if (!px) return;
      const last = recent[recent.length - 1];
      if (!last || at - last.at > PAUSE_MS || px * last.px < 0) {
        recent = [{ at: at - (Math.abs(px) >= CLICK_PX ? CLICK_MS : FIRST_MS), px: 0 }];
        if (px * hand < 0) hand = 0;
      }
      const gap = at - recent[recent.length - 1].at;
      recent.push({ at, px });
      while (recent.length > 2 && recent[1].at < at - WHEEL_WINDOW_MS) recent.shift();
      let sum = 0;
      for (let i = 1; i < recent.length; i++) sum += recent[i].px;
      pace = sum / Math.max(FIRST_MS / 2, at - recent[0].at);
      holds = at + Math.max(HOLD_MS, HOLD_GAPS * gap);
    },
    step(dt, now) {
      if (now > holds) pace = 0;
      hand += (pace - hand) * (1 - Math.exp(-dt / WHEEL_HAND_MS));
      const size = Math.abs(hand);
      const want = Math.sign(hand) * WHEEL_TOP * (size / (size + WHEEL_HALF)) ** WHEEL_CURVE;
      if (Math.abs(want) > Math.abs(speed) || want * speed < 0) {
        const push = WHEEL_PUSH * dt;
        speed += Math.max(-push, Math.min(push, (want - speed) * (1 - Math.exp(-dt / WHEEL_NEAR_MS))));
      } else {
        speed += (want - speed) * (1 - Math.exp(-dt / WHEEL_GLIDE_MS));
        speed -= Math.sign(speed) * Math.min(WHEEL_SETTLE * dt, Math.abs(speed));
      }
      return speed;
    },
    stop() {
      recent = [];
      pace = 0;
      hand = 0;
      speed = 0;
    },
  };
}
