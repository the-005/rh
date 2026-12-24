/**
 * Which picture each image carries, so that no two on the screen are the same
 * (23 Dec). They were given out at random, and in one view out of eight the
 * same photo was there twice, now and then three times.
 *
 * An image gets the picture for its next depth cycle while nobody can see it:
 * its own as before, unless one that could share the screen with it has that
 * one, then another. What it was given for a cycle is remembered, so
 * scrolling back shows the same pictures again.
 */

import { tuning } from "./tuning";

/** What an image lends to be given pictures: its live place, and the ones it has. */
export type Hand = {
  key: string;
  state: { absoluteZOffset: number; lastCycle: number; cycleX: number; cycleY: number };
  /** The picture it carries (its place in the pool)… */
  now: number;
  /** …and the one it comes round with next, once that's been given. */
  next: { cycle: number; picture: number; x: number; y: number } | null;
  /** Whether it goes away on a scroll down, as the camera is now. */
  away: () => boolean;
};

/** How far apart two images can be and still share the screen, in the lattice's units; kept by the frame loop. */
const reach = { x: 620, y: 380 };
export const setScreenReach = (tan: number, aspect: number) => {
  reach.x = 2 * SIGHT * tan * aspect + 55;
  reach.y = 2 * SIGHT * tan + 32;
};
/** Images show from the camera to about this deep. */
const SIGHT = 430;

const hands = new Map<string, Hand>();
export const holdHand = (hand: Hand) => {
  hands.set(hand.key, hand);
  return () => {
    if (hands.get(hand.key) === hand) hands.delete(hand.key);
  };
};

/** What was given, by image and cycle; the oldest go first. */
const given = new Map<string, number>();
const REMEMBER = 6000;
export const forgetPictures = () => given.clear();

const mod = (a: number, n: number) => ((a % n) + n) % n;

/** The pictures of every image that could be on screen together with this one, at that place and depth. */
function heldNear(hand: Hand, place: { x: number; y: number }, depth: number) {
  const end = tuning.depthFadeEnd;
  const away = hand.away();
  const held = new Set<number>();
  // Near enough across the screen, and in sight during the same stretch of
  // scroll: moving the same way they keep their distance in depth, moving
  // opposite ways they meet halfway.
  const together = (h: Hand, x: number, y: number, z: number) =>
    Math.abs(x - place.x) < reach.x &&
    Math.abs(y - place.y) < reach.y &&
    (h.away() === away ? Math.abs(z - depth) < SIGHT : z + depth < 2 * SIGHT);
  for (const h of hands.values()) {
    if (h === hand) continue;
    const z = mod(h.state.absoluteZOffset, end);
    if (together(h, h.state.cycleX, h.state.cycleY, z)) held.add(h.now);
    if (h.next && together(h, h.next.x, h.next.y, z - end)) held.add(h.next.picture);
  }
  return held;
}

/** The picture for an image's depth cycle, at that cycle's place. `own` is the one it would carry, `depth` how deep it is there. */
export function pictureFor(
  hand: Hand,
  cycle: number,
  own: number,
  count: number,
  place: { x: number; y: number },
  depth: number,
  loaded: (picture: number) => boolean
): number {
  const memo = `${hand.key}|${cycle}`;
  const before = given.get(memo);
  if (before !== undefined && before < count) return before;
  return give(memo, own, count, heldNear(hand, place, depth), loaded);
}

/** Just before an image comes into sight: another picture, if one it will share the screen with has come to hold the same; else null. */
export function pictureInstead(
  hand: Hand,
  cycle: number,
  has: number,
  count: number,
  place: { x: number; y: number },
  depth: number,
  loaded: (picture: number) => boolean
): number | null {
  const held = heldNear(hand, place, depth);
  if (!held.has(has)) return null;
  const picture = give(`${hand.key}|${cycle}`, has, count, held, loaded);
  return picture === has ? null : picture;
}

function give(memo: string, own: number, count: number, held: Set<number>, loaded: (picture: number) => boolean) {
  const first = mod(own, count);
  let picture = first;
  // Its own; if another holds that, or it hasn't loaded, a jump through the pool
  // at a time (neighbours in it are one project's) to the first free one that
  // has, so none is waited for in the middle of a scroll. The rest load while
  // the gallery rests (texture-manager.ts). As a visit starts none has: then
  // its own, or the first free one.
  if (held.has(picture) || !loaded(picture)) {
    const jump = Math.max(1, Math.round(count * 0.382));
    let free = held.has(picture) ? -1 : picture;
    for (let tries = 1; tries < count; tries++) {
      picture = (picture + jump) % count;
      // The jump may come round before it has been everywhere.
      if (picture === first) picture = (picture + 1) % count;
      if (held.has(picture)) continue;
      if (loaded(picture)) {
        free = picture;
        break;
      }
      if (free < 0) free = picture;
    }
    picture = free < 0 ? first : free;
  }
  if (given.size >= REMEMBER) given.delete(given.keys().next().value as string);
  given.set(memo, picture);
  return picture;
}
