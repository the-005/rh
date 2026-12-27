/**
 * The image under the pointer grows a little (the owner's pick of three,
 * 26 Dec, from the "hover state and cursor" ticket), on top of coming to full
 * strength (scene.tsx). Since 24 December nearly every image is at full
 * strength as the gallery rests, so pointing at one showed nothing.
 */

/** This much bigger, on an ease of this long (four of them and it's there). */
const GROWS = 0.07;
const GROW_MS = 90;
/** Only where there's a pointer to point with: a tap leaves the image it touched as if pointed at. */
const POINTS = window.matchMedia("(hover: hover)").matches;

/** Not asked for this long: the plane was away in a project, and comes back at its own size. */
const AWAY_MS = 200;

/** How far each plane has grown (0 to 1) and when it was last asked, by its state in MediaPlane. */
const planes = new WeakMap<object, { grown: number; at: number }>();

/** The plane's size this frame, easing towards what the pointer asks. Called once a frame. */
export function sizeUnderPointer(plane: object, hovered: boolean, ms: number) {
  if (!POINTS) return 1;
  const last = planes.get(plane);
  if (!hovered && !last) return 1;
  // A clicked image flies off as big as it was, and lands at its own size (scene.tsx): still grown, it jumped there.
  const at = performance.now();
  const was = last && at - last.at < AWAY_MS ? last.grown : 0;
  const grown = was + ((hovered ? 1 : 0) - was) * (1 - Math.exp(-ms / GROW_MS));
  if (hovered || grown > 0.001) planes.set(plane, { grown, at });
  else planes.delete(plane);
  return 1 + GROWS * grown;
}

/**
 * Of images lying over each other at one point, nearest first, each with its
 * strength: the one that makes up most of what's seen there. A nearer one
 * covers those behind it by its own strength. The strongest was picked, and
 * over one still coming in that was often the one behind it (26 Dec).
 */
export function mostSeen<T extends { o: number }>(hits: T[]): T | null {
  let uncovered = 1;
  let most = 0;
  let best: T | null = null;
  for (const hit of hits) {
    const seen = uncovered * hit.o;
    if (seen > most) {
      most = seen;
      best = hit;
    }
    uncovered *= 1 - hit.o;
  }
  return best;
}
