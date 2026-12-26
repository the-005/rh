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

/** How far each plane has grown (0 to 1), by its state in MediaPlane. */
const grown = new WeakMap<object, number>();

/** The plane's size this frame, easing towards what the pointer asks. Called once a frame. */
export function sizeUnderPointer(plane: object, hovered: boolean, ms: number) {
  if (!POINTS) return 1;
  const was = grown.get(plane) ?? 0;
  if (!hovered && was < 0.001) return 1;
  const now = was + ((hovered ? 1 : 0) - was) * (1 - Math.exp(-ms / GROW_MS));
  grown.set(plane, !hovered && now < 0.001 ? 0 : now);
  return 1 + GROWS * now;
}
