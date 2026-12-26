/**
 * A video's loop and its film, one in terms of the other: a clicked video
 * freezes, flies, and its film plays on from that moment once it's at full
 * size; closed, the frame on screen flies home, and there the loop goes on (the
 * owner's pick of three, 26 Dec).
 */
import type { MediaItem } from "~/src/infinite-canvas/types";

/** A loop is pieces of the film joined with straight cuts. Where in the film the loop is at `t`. */
export function filmTime({ pieces }: MediaItem, t: number): number {
  if (!pieces?.length) return t;
  let left = t;
  for (const { s, e } of pieces) {
    if (left < e - s) return s + left;
    left -= e - s;
  }
  return pieces[0].s;
}

/** Where in its loop a moment of the film is; for one that isn't in it, the start of the piece that comes next. */
export function loopTime({ pieces }: MediaItem, at: number): number {
  let before = 0;
  for (const { s, e } of pieces ?? []) {
    if (at < e) return before + Math.max(0, at - s);
    before += e - s;
  }
  return 0;
}
