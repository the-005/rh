/**
 * On trial (26 Dec): `?video=a` or `b`, two ways for a video to go between the
 * gallery and its project page, to compare; without it, as it was: its still
 * flies, and the film starts at 0:00. Read once, as the page opens.
 *
 * a: the picture you click stands still, flies and lands as it was, and in the
 *    strip the film goes on from that moment. Closing, the frame on screen
 *    flies home, and there the loop goes on.
 * b: it never stops. The loop plays on as it flies and lands, and the film
 *    takes over at the same moment; closing, the film plays on as it flies
 *    home, and there the loop takes over.
 */
import type { MediaItem } from "~/src/infinite-canvas/types";

const way = new URLSearchParams(window.location.search).get("video");
export const VIDEO_WAY: "a" | "b" | null = way === "a" || way === "b" ? way : null;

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
