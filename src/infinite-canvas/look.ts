/**
 * Which way the gallery is composed (24 Dec). Scenes and families in turn is
 * the owner's pick (25 Dec: "go with mix"). The others are one link away to
 * compare with, until it ships: `?look=b` (scenes) and `?look=c` (families)
 * alone, `?look=site` the composer's first look, and `?look=start` the lattice
 * the gallery had until then, unchanged. Read once, as the page opens.
 *
 * `?arrive=1`, `2` or `3`: how many images may come into sight at once
 * (composer.ts, TURNS), to compare. Two in half a second for scenes and
 * families, three for the first look.
 *
 * `?come=a`, `b` or `c`: three ways for images to come into sight (come.ts), to
 * compare. Without it, as they did.
 */
import type { WAYS } from "./come";
import type { AtOnce, Kind } from "./composer";
import { AS_BEFORE } from "./feel";

const params = new URLSearchParams(window.location.search);
const asked = params.get("look");
export const LOOK: Kind | "start" = asked === "b" || asked === "c" || asked === "site" || asked === "start" ? asked : "mix";
/** Images are placed by the composer (composer.ts), not in the lattice. `?feel=start` is older still. */
export const COMPOSED = LOOK !== "start" && !AS_BEFORE;
export const KIND: Kind = LOOK === "start" ? "site" : LOOK;
const arrive = Number(params.get("arrive"));
export const AT_ONCE: AtOnce = arrive === 1 || arrive === 2 || arrive === 3 ? arrive : KIND === "site" ? 3 : 2;
const come = params.get("come");
export const COME: keyof typeof WAYS | null =
  COMPOSED && KIND !== "site" && (come === "a" || come === "b" || come === "c") ? come : null;
