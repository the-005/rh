/**
 * Which version of the gallery runs. The site's own is the default; two more
 * are kept one link away to compare with, until the owner has picked (23 Dec,
 * a night on how scrolling feels): `?feel=start` is the gallery as it was
 * before that night, its bugs included, and `?feel=alt` the runner-up. Read
 * once, as the page opens.
 */
const params = new URLSearchParams(window.location.search);
const asked = params.get("feel");
export const FEEL: "site" | "alt" | "start" = asked === "start" || asked === "alt" ? asked : "site";
/** The gallery as it was before 23 Dec. */
export const AS_BEFORE = FEEL === "start";
/**
 * On trial, for the owner to compare (24 Dec): `?hover=fades` lets the image
 * under the cursor go as the others do when it flies past the camera. As it is,
 * it stays at full strength and swells over more than half the window, in one
 * scroll out of six.
 */
export const HOVER_FADES = params.get("hover") === "fades";
