/**
 * Images come into sight one after another, not in bunches, and are where you
 * left them when you come back (23 and 24 Dec).
 *
 * Their depths start evenly spread within each column of the lattice, but what
 * comes up next is a dozen columns together, from both sides, some out of the
 * fog and some sliding in from the screen's edges, and every pan flips a few
 * to the other side: in a quarter second of scrolling up to twice as many came
 * as on average, then hardly any. So images are moved in depth while nobody can
 * see them, until they come at even distances.
 *
 * The scroll has slots for that, evenly spaced and always at the same places,
 * as many as the lattice has images to show. An image that can't be moved (it
 * can be seen, if only faintly) takes the slot nearest to when it comes. Of the
 * rest, one whose slot is taken moves to the nearest free one, an empty slot
 * near by is filled from further on, and all others stay as they are.
 *
 * An image is on screen for a run, then out of sight, then on screen again for
 * its next run, at its next place with its next picture. Out of sight it has
 * two ways back: into the run it came from, if the scroll turns round, and on
 * to the next. Each is placed on its own: the shift between the two is made
 * halfway, where it can't be seen. A run nobody has seen yet goes where it's
 * needed. One that has been seen stays within KEEP of where it was, so scrolling
 * on and back finds the same view (a real space stays where you left it).
 * Unseen ones also trade places, so that they pass clear of each other on the
 * way (the client: no collisions) and leave one after another too.
 *
 * Tried first as numbers, on thousands of layouts. Scrolls after a rest with a
 * quarter second above 1.5 times the average: before this 8 or 9 in 10; with
 * the first version, which evened out the distances between neighbours instead,
 * 1 in 20 (1 in 6 after a pan); now fewer than 1 in 500.
 */

import { CHUNK_SIZE } from "./constants";
import { tuning } from "./tuning";

/** Where an image is and what's been done to it, kept while it's in the lattice (and after, for coming back). */
export type SpacedState = {
  absoluteZOffset: number;
  lastCycle: number;
  cycleX: number;
  cycleY: number;
  opacity: number;
  /** By depth cycle: how much deeper the run after it was put than the run before it. */
  turns: Map<number, number>;
  /** By run: where the camera was when it was first and last seen, and how far it has been moved since. */
  seen: Map<number, { fromX: number; fromY: number; x: number; y: number; moved: number }>;
  /** Faint in the fog: how much deeper it should be, still to be made up by running faster or slower (drift). */
  owed: number;
  /** How much faster or slower it runs for that now, as a share of the movement. */
  gain: number;
  /** Out of sight: the depth cycle it's in, and whether it's past the halfway point, placed for the next run. */
  unseenIn: number | null;
  pastHalf: boolean;
};

/** What an image's plane lends to be spaced: its live place, and what comes next. */
export type Spaced = {
  state: SpacedState;
  cx: number;
  cy: number;
  height: number;
  /** Width over height of the picture it carries in this depth cycle. */
  aspect: (cycle: number) => number;
  /** Where in the lattice it is in this depth cycle. */
  place: (cycle: number) => { x: number; y: number };
  /** Whether the picture it carries in this depth cycle has loaded. */
  ready: (cycle: number) => boolean;
  /** Called while it's still unseen and due soon: a last look at its picture (pictures.ts). `next`: it comes with its next cycle's. */
  soon: (next: boolean) => void;
};

export type SpacingView = {
  /** The camera, its lean included. */
  x: number;
  y: number;
  /** The camera without its lean: what a pan moves. */
  panX: number;
  panY: number;
  /** Half of what the window shows across and down, at a distance of one… */
  halfX: number;
  halfY: number;
  /** …and the most it has shown since the gallery last moved: what a narrowed window hides stays put. */
  seesX: number;
  seesY: number;
  /** All the scroll so far; the slots lie along it. */
  scroll: number;
  /** How much deeper than usual the fog begins, and how strongly an image this deep shows through it. */
  haze: number;
  through: (depth: number) => number;
  /** Since the last time: how far it was panned, and how far it moved in all. */
  panned: number;
  moved: number;
  /** Whether an image at this place goes away on a scroll down (scene.tsx, comesCloser). */
  goesAway: (place: { x: number; y: number }) => boolean;
  /** Whether the lattice's edge hides this column (scene.tsx, gridFade). */
  hidden: (cx: number, cy: number) => boolean;
};

/** Depth at which an image coming out of the fog starts to be seen (at a quarter of its strength)… */
const SEEN = 390;
/** …at which one coming from the camera does… */
const FROM_CAMERA = 90;
/** …and from which it can't be told from the page (2% of its strength), and may be moved. */
export const UNSEEN = 452;
/** Going faint in the fog, from this deep on, one may run up to this much faster or slower than the rest, more the fainter it is. */
const FAINT = 340;
const DRIFT = 0.5;
/** It eases into that over about this long, and out of it as less than DRIFT_NEAR is left to make up. */
const DRIFT_EASE_MS = 120;
const DRIFT_NEAR = 12;
/**
 * About how many images are in sight: this many times what the window shows
 * across and down (10 or 11 on a laptop). With under FEW of that the haze thins,
 * with over MANY it thickens, by HAZE_PER_IMAGE units of depth for each image
 * beyond, and otherwise it stays as it is: images come out of it, so while it
 * shifts they don't come quite on time. Without it 1 layout in 60 came to rest
 * with 6 images or with 15, and right after a pan it could be 4, or 17.
 */
const IN_SIGHT = 33;
const FEW = 0.86;
const MANY = 1.14;
const HAZE_PER_IMAGE = 14;
const HAZE_MOST = 42;
/** Counted as in sight from this strength on. */
const IN_SIGHT_FROM = 0.1;
/** The point between two runs where an image takes the next one's place. */
const HALF = 705;
/** The most two runs' places can differ, so neither starts before it's out of sight. */
const MOST = 190;
/** Off the screen's edges an image going away comes into view up to this deep. */
const EDGE_MAX = 397;
/** One that came into sight this short a scroll ago still has its slot. */
const JUST_CAME = 25;
/** A run that's been seen may be moved this much… */
const KEEP = 30;
/** …this much if it's off the screen's edge… */
const KEEP_OFF_EDGE = 45;
/** …this much if the view was panned while it was on screen… */
const KEEP_PANNED = 150;
/** …and freely once it has been panned since. This far counts as a pan. */
const PANNED = 10;
/** Images are moved this share of the way to their slot at a time. */
const PULL = 0.5;
/** Panned further than this since the last time, those on their way in over the edge are let in: put off each time, they never came. */
const PANS = 3;
/** At most this many empty slots are filled at a time, up to this far ahead. */
const FILL = 4;
const FILL_TO = 450;
/** Half an image's size, about: how far past the window's edge its place can be with a part of it showing. */
const HALF_IMAGE = 13;
/** Images in one cell of the lattice, all three layers. */
const PER_CELL = 6;
/** An image due within this much scroll is about to come. */
const SOON = 220;
/** Trading places: among the next this many, with one up to this far along the queue, at most this many trades at a time,
 *  not in the last this much scroll before one comes, and for at most this long (it goes on from there the next time:
 *  a slow phone never pays for it in a frame). */
const TRADE_FIRST = 12;
const TRADE_SPAN = 9;
const TRADES = 6;
const TRADE_BEFORE = 8;
const TRADE_MS = 0.5;
let tradeFrom = 0;
/** Two images this close across the screen shouldn't be this close in depth: they'd ease apart while the gallery rests (MediaPlane). */
const OVER = 62;
const APART = 56;
/** Two leaving within this of each other are crowded; how much that counts next to the above. */
const LEAVE_GAP = 16;
const LEAVE_WEIGHT = 1.2;
/** Lying over another on the way counts for this much, looked at this many points along the run, for as long as both show well. */
const COVER_WEIGHT = 4;
const COVER_LOOKS = 4;
const SHOWS_FROM = 40;
const SHOWS_TO = 385;

/** Where images are seen, lost, off the edge and faint, with the haze as it is now. */
const depths = { seen: SEEN, unseen: UNSEEN, edge: EDGE_MAX, faint: FAINT };

/** One coming appearance: an image's run, due after so much more scroll. */
type Due = {
  p: Spaced;
  /** The depth cycle whose far half it's in, or was: the run before is this one, the run after the next. */
  cycle: number;
  run: number;
  /** Out of the fog (the run it came from), or from the camera's side (the next). */
  fog: boolean;
  /** Already round to the camera's side, only off the screen's edge still. */
  offEdge: boolean;
  in: number;
  z: number;
  x: number;
  y: number;
  width: number;
  /** How deep it comes over the screen's edge. */
  edge: number;
  /** How far it may be moved from where it was seen; Infinity if it wasn't. */
  keep: number;
  movable: boolean;
  /** Still in sight, only faint: how far it may drift this time. */
  drift?: number;
};

/** Something on screen now: where, and which way it goes on a scroll down (1 away, -1 closer). */
type OnScreen = { p: Spaced; x: number; y: number; width: number; z: number; way: number };

const mod = (a: number, n: number) => ((a % n) + n) % n;

/** Images whose column was left behind, for when the view is panned back: where they were, at how much scroll. */
const left = new Map<string, { state: SpacedState; scrolled: number; away: boolean }>();
const LEFT_MAX = 3000;
export function leaveBehind(key: string, state: SpacedState, scrolled: number, away: boolean) {
  left.delete(key);
  left.set(key, { state, scrolled, away });
  if (left.size > LEFT_MAX) left.delete(left.keys().next().value as string);
}
export const forgetLeftBehind = () => left.clear();
/** Where an image left behind would be by now, had it kept going with the scroll; undefined if it's new. */
export function pickUp(key: string, scrolled: number, goesAway: (place: { x: number; y: number }) => boolean) {
  const was = left.get(key);
  if (!was) return undefined;
  const { state } = was;
  const away = goesAway({ x: state.cycleX, y: state.cycleY });
  return {
    ...state,
    absoluteZOffset: state.absoluteZOffset + (scrolled - was.scrolled) * (away ? 1 : -1),
    opacity: 0,
    owed: 0,
    gain: 0,
  };
}

/**
 * This frame's share of a faint image's drift, in depth, for how far the
 * gallery moved (a pan too: nobody sees it then either). Moved in one go each
 * time the images were spaced, the faintest ones jerked fifteen times a second.
 */
export function drift(state: SpacedState, moved: number, frameMs: number) {
  if (!state.owed && !state.gain) return 0;
  const z = mod(state.absoluteZOffset, tuning.depthFadeEnd);
  const faint = Math.min(1, Math.max(0, (z - FAINT) / (UNSEEN - FAINT)));
  const goal = Math.min(1, Math.max(-1, state.owed / DRIFT_NEAR)) * DRIFT * faint;
  state.gain += (goal - state.gain) * (1 - Math.exp(-frameMs / DRIFT_EASE_MS));
  if (Math.abs(state.gain) < 0.002 && Math.abs(state.owed) < 0.2) {
    state.gain = 0;
    state.owed = 0;
    return 0;
  }
  const by = state.gain * moved;
  state.owed -= by;
  return by;
}

/** Moves the images nobody can see so the next appearances, either way, come at even distances. Returns how far the haze
 *  should shift for the number in sight. */
export function spaceOut(planes: Map<string, Spaced>, view: SpacingView, scrollingDown: boolean): number {
  const end = tuning.depthFadeEnd;
  depths.seen = SEEN + view.haze;
  depths.unseen = UNSEEN + Math.max(0, view.haze);
  depths.edge = EDGE_MAX + view.haze;
  depths.faint = FAINT + view.haze;
  let inSight = 0;
  const edgeOf = (x: number, y: number, width: number, height: number) =>
    Math.max(FROM_CAMERA, (Math.abs(x - view.x) - width / 2) / view.seesX, (Math.abs(y - view.y) - height / 2) / view.seesY);

  const down: Due[] = [];
  const up: Due[] = [];
  /** How much more scroll until each image on screen leaves it, either way. */
  const leavingDown: number[] = [];
  const leavingUp: number[] = [];
  const columns = new Map<string, Spaced[]>();
  const onScreenNow: OnScreen[] = [];

  for (const p of planes.values()) {
    const key = `${p.cx},${p.cy}`;
    const column = columns.get(key);
    if (column) column.push(p);
    else columns.set(key, [p]);

    const { state, height } = p;
    let z = mod(state.absoluteZOffset, end);
    const cycle = Math.floor(state.absoluteZOffset / end);

    // Out of sight: halfway between its two runs it takes the other one's place.
    if (z >= depths.unseen) {
      // What a drift had left to make up, at once now that nobody sees it.
      if (state.owed && z + state.owed >= depths.unseen && z + state.owed < end - 0.5) {
        state.absoluteZOffset += state.owed;
        z += state.owed;
      }
      state.owed = 0;
      state.gain = 0;
      if (state.unseenIn !== cycle) {
        state.unseenIn = cycle;
        state.pastHalf = z >= HALF;
      }
      const turn = state.turns.get(cycle) ?? 0;
      if (!state.pastHalf && z >= HALF) {
        state.pastHalf = true;
        state.absoluteZOffset += turn;
        z += turn;
      } else if (state.pastHalf && z - turn < HALF) {
        state.pastHalf = false;
        state.absoluteZOffset -= turn;
        z -= turn;
      }
    } else {
      state.unseenIn = null;
      if (z < depths.faint) state.owed = 0;
    }

    if (view.hidden(p.cx, p.cy)) continue;
    const away = view.goesAway({ x: state.cycleX, y: state.cycleY });
    const [onward, back] = away ? [down, up] : [up, down];
    const keepOf = (run: number, most: number) => {
      const was = state.seen.get(run);
      if (!was || Math.hypot(was.x - view.panX, was.y - view.panY) > PANNED) return Number.POSITIVE_INFINITY;
      return Math.hypot(was.x - was.fromX, was.y - was.fromY) > PANNED ? KEEP_PANNED : most;
    };
    const { cycleX, cycleY } = state;
    const width = height * p.aspect(cycle);
    const edge = edgeOf(cycleX, cycleY, width, height);

    if (z >= depths.unseen) {
      const turn = state.turns.get(cycle) ?? 0;
      const before = state.pastHalf ? z - turn : z;
      const after = state.pastHalf ? z : z + turn;
      const next = p.place(cycle + 1);
      const nextWidth = height * p.aspect(cycle + 1);
      const nextEdge = edgeOf(next.x, next.y, nextWidth, height);
      const base = { p, cycle, offEdge: false, movable: true };
      if (edge < depths.seen)
        back.push({
          ...base,
          run: cycle,
          fog: true,
          in: before - depths.seen,
          z: before,
          x: cycleX,
          y: cycleY,
          width,
          edge,
          keep: keepOf(cycle, KEEP),
        });
      if (nextEdge < depths.edge)
        onward.push({
          ...base,
          run: cycle + 1,
          fog: false,
          in: end - after + nextEdge,
          z: after,
          x: next.x,
          y: next.y,
          width: nextWidth,
          edge: nextEdge,
          keep: keepOf(cycle + 1, KEEP),
        });
      continue;
    }

    const onScreen = z >= edge - 3 && edge < depths.seen;
    if (onScreen && state.opacity > 0.05) {
      const was = state.seen.get(cycle);
      if (was) {
        was.x = view.panX;
        was.y = view.panY;
      } else {
        // Only the last few runs matter.
        if (state.seen.size >= 8) state.seen.delete(state.seen.keys().next().value as number);
        state.seen.set(cycle, { fromX: view.panX, fromY: view.panY, x: view.panX, y: view.panY, moved: 0 });
      }
    }
    if (z >= edge && state.opacity * view.through(z) > IN_SIGHT_FROM) inSight++;
    if (onScreen) {
      onScreenNow.push({ p, x: cycleX, y: cycleY, width, z, way: away ? 1 : -1 });
      (away ? leavingDown : leavingUp).push(depths.seen - z);
      (away ? leavingUp : leavingDown).push(z - edge);
    }
    const base = { p, run: cycle, x: cycleX, y: cycleY, width, edge };
    if (edge < depths.edge && edge - z > -JUST_CAME) {
      const offEdge = z < edge - 3 && edge > FROM_CAMERA;
      const keep = keepOf(cycle, KEEP_OFF_EDGE);
      onward.push({ ...base, z, cycle: cycle - 1, fog: false, offEdge: true, in: edge - z, keep, movable: offEdge });
    }
    // One near the screen's edge can be in both queues: left out of this one,
    // it looked like an empty slot, and another came with it.
    if (z >= edge && edge < depths.seen && z > depths.seen - JUST_CAME) {
      // Where it will be once it has drifted, and how much more it may.
      const to = z + state.owed;
      const room = z > depths.faint ? (DRIFT * view.moved * (z - depths.faint)) / (depths.unseen - depths.faint) : 0;
      back.push({
        ...base,
        z: to,
        cycle,
        fog: true,
        offEdge: false,
        in: to - depths.seen,
        keep: 0,
        movable: room > 0,
        drift: room,
      });
    }
  }

  // The way it's going first: that's the half of the time for trading that counts most.
  const started = performance.now();
  for (const queue of scrollingDown ? [down, up] : [up, down]) {
    const [leaving, way] = queue === down ? [leavingDown, 1] : [leavingUp, -1];
    tradePlaces(queue, leaving, columns, onScreenNow, way, view, started);
    takeSlots(queue, way, view);
  }
  // A run that's been seen keeps its picture too.
  for (const due of scrollingDown ? down : up)
    if (!due.offEdge && due.movable && due.drift === undefined && due.in < SOON && due.keep === Number.POSITIVE_INFINITY)
      due.p.soon(!due.fog);

  const usual = IN_SIGHT * view.halfX * view.halfY;
  const beyond = Math.max(0, usual * FEW - inSight) - Math.max(0, inSight - usual * MANY);
  return Math.min(HAZE_MOST, Math.max(-HAZE_MOST, HAZE_PER_IMAGE * beyond));
}

/** Gives each coming appearance its slot, and moves those that aren't in one. */
function takeSlots(queue: Due[], way: number, view: SpacingView) {
  // One slot for each image that has its place within sight, over a whole depth
  // cycle: one comes every 16 units on a laptop. Always at the same places
  // along the scroll, whatever is in them: laid out from the last arrival each
  // time, they shifted, and every image after it with them.
  const across = 2 * (SEEN * view.halfX + HALF_IMAGE);
  const high = 2 * (SEEN * view.halfY + HALF_IMAGE);
  const gap = (tuning.depthFadeEnd * CHUNK_SIZE * CHUNK_SIZE) / (PER_CELL * across * high);
  const into = mod(view.scroll, gap);
  const first = way > 0 ? -into : into - gap;
  const at = (slot: number) => first + slot * gap;
  const taken = new Set<number>();
  /** The slot each of the free ones got: on its way there, it's nearer to another's. */
  const own = new Map<Due, number>();
  const nearestFree = (due: number, from: number, until: number) => {
    const exact = (due - first) / gap;
    const slot = Math.round(exact);
    const side = exact > slot ? 1 : -1;
    for (let d = 0; d < 60; d++)
      for (const s of d ? [slot + side * d, slot - side * d] : [slot])
        if (!taken.has(s) && at(s) >= from && at(s) <= until) return s;
    return undefined;
  };

  queue.sort((a, b) => a.in - b.in);
  const loose: { due: Due; from: number; until: number }[] = [];
  for (const due of queue) {
    if (due.movable && due.drift === undefined && due.in > 0) {
      const [from, until] = reachOf(due);
      loose.push({ due, from, until });
      continue;
    }
    const slot = nearestFree(due.in, Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY);
    if (slot === undefined) continue;
    taken.add(slot);
    if (due.movable) move(due, at(slot) - due.in);
  }
  if (view.panned > PANS) return;

  // Those that have been seen can go least far: they choose first.
  const free = loose.filter(({ due }) => due.keep === Number.POSITIVE_INFINITY);
  for (const { due, from, until } of [...loose.filter(({ due }) => due.keep < Number.POSITIVE_INFINITY), ...free]) {
    const slot = nearestFree(due.in, from, until);
    if (slot === undefined) continue;
    taken.add(slot);
    own.set(due, slot);
    move(due, (at(slot) - due.in) * PULL);
  }

  let filled = 0;
  for (let slot = Math.ceil(-first / gap); at(slot) < FILL_TO && filled < FILL; slot++) {
    if (taken.has(slot) || at(slot) < 2) continue;
    // The next one after it that can come that early, with its picture there: without, it came up in the middle of the window.
    let pick: Due | undefined;
    for (const { due } of free)
      if (due.in > at(slot) + gap * 0.6 && (!pick || due.in < pick.in) && reachOf(due)[0] <= at(slot) && due.p.ready(due.run))
        pick = due;
    if (!pick) continue;
    const had = own.get(pick);
    if (had !== undefined) taken.delete(had);
    own.set(pick, slot);
    taken.add(slot);
    move(pick, at(slot) - pick.in);
    filled++;
  }
}

/** The soonest and the latest it can be due. */
function reachOf(due: Due): [number, number] {
  const { state } = due.p;
  const turn = state.turns.get(due.cycle) ?? 0;
  const was = state.seen.get(due.run);
  // In depth first: by where it may be, and by how far its two runs may differ.
  const lo = Math.max((due.offEdge ? 0.5 : depths.unseen) - due.z, due.fog ? turn - MOST : -MOST - turn);
  const hi = Math.min((due.offEdge ? due.edge - 3 : tuning.depthFadeEnd - 0.5) - due.z, due.fog ? turn + MOST : MOST - turn);
  // Deeper is later out of the fog, and sooner from the camera's side.
  const [from, until] = due.fog ? [due.in + lo, due.in + hi] : [due.in - hi, due.in - lo];
  if (due.keep === Number.POSITIVE_INFINITY || !was) return [from, until];
  return [Math.max(from, due.in - due.keep - was.moved), Math.min(until, due.in + due.keep - was.moved)];
}

/** Whether an appearance can be put off by this much scroll (negative: brought forward), in full. */
function canMove(due: Due, by: number) {
  const [from, until] = reachOf(due);
  return due.in + by >= from && due.in + by <= until;
}

/** Puts an appearance off by this much scroll, or as much of it as it may, leaving the image's other one where it is. */
function move(due: Due, by: number) {
  const { state } = due.p;
  const turn = state.turns.get(due.cycle) ?? 0;
  const was = state.seen.get(due.run);
  if (due.drift !== undefined) {
    const step = Math.min(due.drift, Math.max(-due.drift, by));
    due.drift -= Math.abs(step);
    if (due.drift <= 0) due.movable = false;
    state.owed += step;
    state.turns.set(due.cycle, Math.min(MOST, Math.max(-MOST, turn - step)));
    due.z += step;
    due.in += step;
    if (was) was.moved += step;
    return;
  }
  let put = by;
  if (due.keep < Number.POSITIVE_INFINITY && was) put = Math.min(due.keep, Math.max(-due.keep, was.moved + by)) - was.moved;
  // Deeper is later out of the fog, and sooner from the camera's side.
  const lo = due.offEdge ? 0.5 : depths.unseen;
  const hi = due.offEdge ? due.edge - 3 : tuning.depthFadeEnd - 0.5;
  let dz = Math.min(hi, Math.max(lo, due.z + (due.fog ? put : -put))) - due.z;
  const turned = Math.min(MOST, Math.max(-MOST, due.fog ? turn - dz : turn + dz));
  dz = due.fog ? turn - turned : turned - turn;
  if (!dz || due.z + dz < lo || due.z + dz > hi) return;
  state.turns.set(due.cycle, turned);
  // It's placed for one of its two runs now; moving that one moves it.
  if (due.offEdge || due.fog !== state.pastHalf) state.absoluteZOffset += dz;
  due.z += dz;
  due.in += due.fog ? dz : -dz;
  if (was) was.moved = due.keep < Number.POSITIVE_INFINITY ? was.moved + (due.fog ? dz : -dz) : 0;
}

/**
 * The next few images nobody has seen in that run trade places with others in
 * the queue, where that keeps two from passing over each other on screen, from
 * sitting over each other at one depth, or from leaving at the same moment.
 */
function tradePlaces(
  queue: Due[],
  leaving: number[],
  columns: Map<string, Spaced[]>,
  onScreen: OnScreen[],
  way: number,
  view: SpacingView,
  started: number
) {
  const end = tuning.depthFadeEnd;
  const free = queue
    .filter((due) => due.movable && due.drift === undefined && due.keep === Number.POSITIVE_INFINITY && due.in > TRADE_BEFORE)
    .sort((a, b) => a.in - b.in);
  const leaves = (due: Due) => depths.seen - due.edge;

  // How much of it, or of what it meets, lies covered along its run, if it
  // comes in `at` more scroll: at a few points of the run, against everything
  // that will be on screen then.
  const covered = (due: Due, at: number, not?: Due) => {
    const life = leaves(due);
    const h = due.p.height / 2;
    const w = due.width / 2;
    let sum = 0;
    const against = (p: Spaced, x: number, y: number, width: number, depth: number, z: number, u: number, v: number) => {
      if (p === due.p || p === not?.p || depth < SHOWS_FROM || depth > SHOWS_TO) return;
      const ou = (x - view.x) / depth;
      const ow = width / 2 / depth;
      const across = Math.min(u + w / z, ou + ow) - Math.max(u - w / z, ou - ow);
      if (across <= 0) return;
      const ov = (y - view.y) / depth;
      const oh = p.height / 2 / depth;
      const along = Math.min(v + h / z, ov + oh) - Math.max(v - h / z, ov - oh);
      if (along <= 0) return;
      const share = (across * along) / (4 * Math.min((w * h) / z / z, ow * oh));
      if (share > 0.08) sum += Math.min(1, share * 1.5);
    };
    for (let k = 0; k < COVER_LOOKS; k++) {
      const into = (life * (k + 0.5)) / COVER_LOOKS;
      const z = due.fog ? depths.seen - into : due.edge + into;
      if (z < SHOWS_FROM) continue;
      const u = (due.x - view.x) / z;
      const v = (due.y - view.y) / z;
      const then = at + into;
      for (const o of onScreen) against(o.p, o.x, o.y, o.width, o.z + o.way * way * then, z, u, v);
      for (const o of queue) {
        const on = then - o.in;
        if (o.in > 0 && on >= 0) against(o.p, o.x, o.y, o.width, o.fog ? depths.seen - on : o.edge + on, z, u, v);
      }
    }
    return (sum / COVER_LOOKS) * COVER_WEIGHT;
  };

  const crowding = (due: Due, at: number, not?: Due) => {
    const { p, x, y } = due;
    const z = due.z + (due.fog ? at - due.in : due.in - at);
    let n = 0;
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (const q of columns.get(`${p.cx + i},${p.cy + j}`) ?? []) {
          if (q === p || q === not?.p || Math.abs(q.state.cycleX - x) > OVER || Math.abs(q.state.cycleY - y) > OVER) continue;
          const gap = z - mod(q.state.absoluteZOffset, end);
          if (Math.abs(gap - Math.round(gap / end) * end) < APART) n++;
        }
    const out = at + leaves(due);
    let crowd = 0;
    const near = (other: number) => {
      const gap = Math.abs(other - out);
      if (gap < LEAVE_GAP) crowd += (1 - gap / LEAVE_GAP) ** 2;
    };
    for (const other of leaving) near(other);
    for (const other of queue) if (other !== due && other !== not && other.in >= 0) near(other.in + leaves(other));
    return n + crowd * LEAVE_WEIGHT + covered(due, at, not);
  };

  const first = Math.min(TRADE_FIRST, free.length);
  let trades = 0;
  for (let n = 0; n < first && trades < TRADES; n++) {
    const i = (tradeFrom + n) % first;
    if (performance.now() - started > TRADE_MS) {
      tradeFrom = i;
      return;
    }
    const a = free[i];
    const now = crowding(a, a.in);
    if (now < 0.25) continue;
    let best = 0.12;
    let partner: Due | null = null;
    for (let j = Math.max(0, i - TRADE_SPAN); j < Math.min(free.length, i + TRADE_SPAN + 1); j++) {
      const b = free[j];
      const by = b.in - a.in;
      if (b.p === a.p || !canMove(a, by) || !canMove(b, -by)) continue;
      const better = now + crowding(b, b.in) - crowding(a, b.in, b) - crowding(b, a.in, a);
      if (better > best) {
        best = better;
        partner = b;
      }
    }
    if (!partner) continue;
    const by = partner.in - a.in;
    move(a, by);
    move(partner, -by);
    trades++;
  }
}
