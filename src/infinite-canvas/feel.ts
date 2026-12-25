/**
 * Which version of the gallery runs. The site's own is the default: the one
 * that floats, which the owner picked on 24 Dec after a night on how scrolling
 * feels. Two more are kept one link away to compare with, until it ships:
 * `?feel=quick` starts and stops sooner, and `?feel=start` is the gallery as
 * it was before that night, its bugs included. Read once, as the page opens.
 */
const params = new URLSearchParams(window.location.search);
const asked = params.get("feel");
export const FEEL: "site" | "quick" | "start" = asked === "start" || asked === "quick" ? asked : "site";
/** A phone's top speed through depth, to try others by thumb until it ships:
 *  `?speed=0.45` (TOUCH_DEPTH_MAX in constants.ts; 0.19 is what it was). */
export const TRY_SPEED = Math.min(1, Math.max(0, Number(params.get("speed")) || 0));
/** The gallery as it was before 23 Dec. */
export const AS_BEFORE = FEEL === "start";
