/**
 * Which way the gallery is composed (24 Dec), for the owner to compare until
 * one is picked: the site's own by default, `?look=b` (scenes) and `?look=c`
 * (families), the two the owner likes most (25 Dec), `?look=mix` those two in
 * turn, and `?look=start` the lattice it had until then, unchanged. Read once,
 * as the page opens.
 *
 * `?arrive=1`, `2` or `3`: how many images may come into sight at once
 * (composer.ts, TURNS), to be seen before one is picked. Two in half a second
 * for scenes and families, three for the site's own.
 */
import type { AtOnce, Kind } from "./composer";
import { AS_BEFORE } from "./feel";

const params = new URLSearchParams(window.location.search);
const asked = params.get("look");
export const LOOK: Kind | "start" = asked === "b" || asked === "c" || asked === "mix" || asked === "start" ? asked : "site";
/** Images are placed by the composer (composer.ts), not in the lattice. `?feel=start` is older still. */
export const COMPOSED = LOOK !== "start" && !AS_BEFORE;
export const KIND: Kind = LOOK === "start" ? "site" : LOOK;
const arrive = Number(params.get("arrive"));
export const AT_ONCE: AtOnce = arrive === 1 || arrive === 2 || arrive === 3 ? arrive : KIND === "site" ? 3 : 2;
