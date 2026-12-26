/**
 * A video's loop and its film, one in terms of the other. A clicked video never
 * stops on its way to its project page (the owner's pick of two, 26 Dec): the
 * loop plays on as it flies and lands, and the film takes over at the same
 * moment; closing, the film plays on as it flies home, and there the loop takes
 * over.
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
