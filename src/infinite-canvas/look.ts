/**
 * Which way the gallery is composed (24 Dec), for the owner to compare until
 * one is picked: the site's own by default, `?look=b` and `?look=c` two other
 * ways, and `?look=start` the lattice it had until then, unchanged. Read once,
 * as the page opens.
 */
import { AS_BEFORE } from "./feel";

const asked = new URLSearchParams(window.location.search).get("look");
export type Look = "site" | "b" | "c";
export const LOOK: Look | "start" = asked === "b" || asked === "c" || asked === "start" ? asked : "site";
/** Images are placed by the composer (composer.ts), not in the lattice. `?feel=start` is older still. */
export const COMPOSED = LOOK !== "start" && !AS_BEFORE;
