/**
 * What the gallery shows, composed as you go (24 Dec; the owner: "scattered",
 * too many images arriving together, everything the same, repeating patterns,
 * nothing near the centre; "it changes as you go": quiet stretches, fuller ones).
 *
 * Until then the images sat in a lattice: each came back to its own spot every
 * 900 units of scroll, at its own size, with another photo. Here every image is
 * placed once. The composer looks ahead along the scroll, both ways, and a
 * little to every side, and wherever the view would hold fewer images than that
 * stretch should, it adds one that comes into sight there: it tries a hundred or
 * so (which side, how big, which path across the screen) against everything that
 * will be on screen during that image's whole stay, and keeps the best. None
 * covers another, the middle always holds one, big ones take turns left, centre
 * and right.
 *
 * Once placed an image never moves of its own accord. It goes on through depth
 * past the fog, or behind the camera, and is there again when you come back: the
 * trail you left. Only images nobody has seen yet are ever dropped, when a pan
 * has changed what they'd meet.
 *
 * No three.js and no page in here, so it runs on its own for testing.
 */

import { type Way as Coming, WAYS } from "./come";
import { FAMILIES, SCENES_TALL, SCENES_WIDE, type Spot } from "./scenes";

export type Shape = { aspect: number; project?: string };

/** One image in the gallery: its place, its size, and the picture it always carries. */
export type Run = {
  id: number;
  key: string;
  x: number;
  y: number;
  /** How deep it is now: 0 at the camera; past it below that, far beyond the fog as it grows. */
  depth: number;
  height: number;
  width: number;
  picture: number;
  /** Close to the camera: gone from this deep, whole from this deep. */
  gone: number;
  whole: number;
  /** Somebody has seen it: it stays for good. */
  seen: boolean;
  size: Size;
  /** 1 while nothing lies over it; as a nearer one slides over it, or while others are just arriving, it steps back (look). */
  clear: number;
  /** It has arrived, and is counted (turn). */
  here: boolean;
  /** Over the screen now, or just about; all of it; over the middle ninth. */
  on: boolean;
  inside: boolean;
  middle: boolean;
  /** When it came up inside the window, not over its edge or out of the fog, and over how long. */
  rose?: { at: number; over: number };
  /** It missed its turn as it came in, or made way for another: it stays out for this pass, rather than come up inside the window. */
  out: boolean;
  /** Put to the side of a resting view, in case it's panned: dropped, unseen, once the gallery scrolls instead. */
  spare: boolean;
  /** It was put where it's in sight, far off: it may come up there, out of the distance, as others do on a scroll. */
  emerges?: boolean;
  /** The side of the middle it's on (above and below it on a phone), and whether it's too small to fill it. */
  side?: -1 | 1;
  small?: boolean;
  /** When it had its turn: it fades in from then on. */
  came?: number;
  /** When it had faded away in the fog: it doesn't come straight back out of it. */
  faded?: number;
  /** When it flew past the camera, and which way it was going: a pan can turn it round there (the split). */
  flewBy?: { at: number; away: boolean };
  /** When it last stood behind another that slid over it. */
  gaveWay?: number;
  /** Where the view was as it was last seen. */
  from?: { x: number; y: number };
  /** It came up in an empty middle where one left behind on the way will want to be: it makes way for that. */
  fills?: boolean;
  /** Only with a way to come in (come.ts): how far it has come, 0 to 1; what it leaves another that slides over it; what it
   *  does once the gallery rests (all there, or gone); it goes away, the way the gallery scrolls; it did as it came, so it came from the camera; how much of it is on screen. */
  come?: number;
  room?: number;
  settles?: 0 | 1;
  recedes?: boolean;
  nearby?: boolean;
  /** A drag brought it in, over the edge. */
  slides?: boolean;
  /** It's open far enough to be clearly seen (Way.opens). */
  opened?: boolean;
  /** It drifts off one it rested over: how far in all, for how long already, and how much of it is done. */
  drift?: { x: number; y: number; ms: number; done: number };
  shown?: number;
};

export type Size = "large" | "medium" | "small";

/** The view it composes for: where the camera is, and half of what it shows across and down at a distance of one. */
export type Eye = { x: number; y: number; halfX: number; halfY: number };

/** A way the view can go: through the scroll (+1 down, -1 up), or sideways. */
type Way = { scroll: 1 | -1 } | { x: number; y: number };

/** An image as it stands on screen: middle and half its size, with the screen's edges at -1 and 1. */
type Box = { x: number; y: number; w: number; h: number };

/**
 * The fog images come out of and go into: from FOG_NEAR they fade, at FOG_FAR
 * they're gone (scene.tsx draws it). In the lattice it began at 240 and ended at
 * 480, and two images in five hung there half seen. Now they're in it briefly:
 * 300 to 420, tried first, was still two fifths of a stay at a brisk scroll.
 */
export let FOG_NEAR = 325;
export let FOG_FAR = 405;
/**
 * As the gallery comes to rest the view comes into focus: what's nearer than
 * this is all there, what's deeper is gone (scene.tsx). Nothing hangs half seen.
 */
export let FOCUS = (FOG_NEAR + FOG_FAR) / 2;
/**
 * How strongly an image this deep shows, at this speed through depth (units a
 * millisecond). The slower the gallery goes, the thinner the fog, down to none
 * at rest: at one depth whatever the speed, a slow scroll left every image half
 * seen for half a second and more, and now and then a whole view of them.
 */
export function throughFog(depth: number, pace = 1) {
  const half = Math.min((FOG_FAR - FOG_NEAR) / 2, 6 + 130 * pace);
  const f = clamp((depth - FOCUS + half) / (2 * half), 0, 1);
  return 1 - f * f * (3 - 2 * f);
}
/** Deeper than this nothing shows at all. */
let SEES = 409;
/** From this deep on an image is as good as gone while the gallery moves (a tenth of its strength)… */
let LOST = 389;
/** …at this depth it has clearly arrived (a quarter)… */
let ARRIVED = 379;
/** …and up to here it's solid. */
let SOLID = 345;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const eased = (t: number) => clamp(t, 0, 1) ** 2 * (3 - 2 * clamp(t, 0, 1));

/**
 * Puts the fog here. Scenes and families are seen from farther off than the
 * site's own look (25 Dec; the owner: the smallest image, as it fades in, could
 * be smaller; too many still arrive at once; some quiet moments are thin). An
 * image that comes out of the fog farther away is smaller there, and stays
 * longer: as many in view, with fewer arriving.
 */
export function seeTo({ near, far }: { near: number; far: number }) {
  FOG_NEAR = near;
  FOG_FAR = far;
  FOCUS = (near + far) / 2;
  LOST = near + 0.8 * (far - near);
  ARRIVED = near + 0.675 * (far - near);
  SOLID = near + 0.25 * (far - near);
  SEES = LOST + 20;
}

/** The same for a way to come in (come.ts), which spreads it out. */
function seeWay(way: Coming) {
  FOG_NEAR = way.full;
  FOG_FAR = way.far;
  FOCUS = way.focus;
  LOST = way.lost;
  ARRIVED = way.arrived;
  SOLID = way.solid;
  SEES = way.gone;
}

/** The numbers a composition goes by. Sizes are shares of the screen's height at 300 deep, so they hold on any screen. */
export type Rules = {
  /** The images in view in each kind of stretch, and how long one lasts, in units of scroll. */
  stretches: { images: number; share: number; from: number; to: number }[];
  /** The same between scenes and families (scenes.ts), which bring their own. */
  between: Rules["stretches"];
  /** Never more than this many. */
  most: number;
  sizes: Record<
    Size,
    {
      from: number;
      to: number /** How tall it may get as it passes, and how tall one comes in from the camera. */;
      top: number;
      enter: number;
    }
  >;
  /** No image gets wider than this share of the screen. */
  widest: number;
  /** A large one is this much of the screen's height or more. */
  large: number;
  /** A view always holds one at least this tall. */
  anchor: number;
  /** How much it's worth to have one by the left or right edge, where none is. */
  outward: number;
  /** Clear space around each image, as a share of the screen's height. */
  air: number;
  /** A view covers at least this share of the screen (0: it may be emptier). */
  covers: number;
  /** A view of one or two images holds one at least this tall, or a third comes in: two small ones looked thin (0: it may be thin). */
  carries: number;
  /** One may pass behind another this many times as deep (0: never), with at most this share of it hidden. */
  behind: number;
  hides: number;
  /** For a screen that's taller than it's wide. */
  tall: boolean;
};

/** How many images may come into sight at once: so many in so long, planned at least so far apart along the scroll, and within a scene. */
export const TURNS = {
  1: { ms: 270, apart: 56, within: [58, 76] },
  2: { ms: 500, apart: 45, within: [45, 58] },
  3: { ms: 300, apart: 24, within: [26, 40] },
} as const;
export type AtOnce = keyof typeof TURNS;

export const LAPTOP: Rules = {
  stretches: [
    { images: 2.55, share: 0.24, from: 420, to: 760 },
    { images: 3.2, share: 0.24, from: 420, to: 820 },
    { images: 4.6, share: 0.12, from: 260, to: 460 },
    { images: 6.3, share: 0.2, from: 420, to: 760 },
    { images: 7.4, share: 0.2, from: 480, to: 800 },
  ],
  between: [
    { images: 2.2, share: 0.6, from: 300, to: 600 },
    { images: 3.2, share: 0.4, from: 300, to: 600 },
  ],
  most: 8,
  sizes: {
    large: { from: 0.31, to: 0.44, top: 0.57, enter: 0.5 },
    medium: { from: 0.125, to: 0.2, top: 0.42, enter: 0.34 },
    small: { from: 0.078, to: 0.105, top: 0.24, enter: 0.2 },
  },
  widest: 0.52,
  large: 0.36,
  anchor: 0.2,
  outward: 1.8,
  air: 0.025,
  carries: 0,
  covers: 0,
  behind: 0,
  hides: 0,
  tall: false,
};

export const PHONE: Rules = {
  stretches: [
    { images: 2.8, share: 0.24, from: 420, to: 760 },
    { images: 3.4, share: 0.24, from: 420, to: 820 },
    { images: 4, share: 0.08, from: 200, to: 380 },
    { images: 5.4, share: 0.44, from: 480, to: 860 },
  ],
  between: [
    { images: 2.2, share: 0.7, from: 300, to: 600 },
    { images: 3, share: 0.3, from: 300, to: 600 },
  ],
  most: 6,
  sizes: {
    large: { from: 0.19, to: 0.28, top: 0.42, enter: 0.38 },
    medium: { from: 0.11, to: 0.16, top: 0.33, enter: 0.27 },
    small: { from: 0.06, to: 0.085, top: 0.2, enter: 0.17 },
  },
  widest: 0.86,
  large: 0.26,
  anchor: 0.16,
  outward: 0.8,
  air: 0.016,
  carries: 0,
  covers: 0,
  behind: 0,
  hides: 0,
  tall: true,
};

/**
 * Scenes and families, tuned on 25 Dec with the owner: images start smaller, one
 * may pass behind another, and two small ones are never all there is (it looked
 * thin). They're seen from farther off, too (seeTo).
 */
const farther = (rules: Rules, small: { from: number; to: number }, carries: number, covers: number): Rules => ({
  ...rules,
  between: [
    { images: 2.4, share: 0.5, from: 300, to: 600 },
    { images: 3.5, share: 0.5, from: 300, to: 600 },
  ],
  sizes: { ...rules.sizes, small: { ...rules.sizes.small, ...small } },
  carries,
  covers,
  behind: 1.35,
  hides: 0.35,
});
const LAPTOP_FARTHER = farther(LAPTOP, { from: 0.065, to: 0.1 }, 0.28, 0.13);
const PHONE_FARTHER = farther(PHONE, { from: 0.065, to: 0.09 }, 0.2, 0.14);

/** Where the fog lies in this look (seeTo). */
export const fogOf = (look: Kind, come: keyof typeof WAYS | null = null) =>
  come ? { near: WAYS[come].full, far: WAYS[come].gone } : look === "site" ? { near: 325, far: 405 } : { near: 560, far: 680 };

/** The rules for this look, on a screen that's taller than it's wide or not. */
export function rulesFor(look: Kind, tall: boolean): Rules {
  if (look === "site") return tall ? PHONE : LAPTOP;
  return tall ? PHONE_FARTHER : LAPTOP_FARTHER;
}

/** It composes this far ahead, both ways; an image is asked for about a second before it shows. */
const AHEAD = 460;
/** …in steps this long. */
const STEP = 12;
/** …and looks at an image's stay this often. */
const LOOK = 18;
/** It makes sure of the middle this many steps further on. */
const HOLES = 4;
/** Two images this close (a share of the screen's height) count as touching: the farther has made way by then. */
const TOUCHING = 0.004;
/** A scene or a family is placed when what's composed comes this close to it, beyond the fog. */
const GATHERS = -69;
/** Slower than this through depth (units a millisecond) it as good as rests: a brisk scroll is 0.3. */
const SLOW = 0.11;
/** …and up to this pace one may come up in an empty middle where one sees farther. */
const BRISK = 0.36;
/** With nothing in the middle for this long, one comes up there, over this long. */
const RISES_AFTER_MS = 110;
const RISES_MS = 260;
/** An image asks for its turn as it comes to show this strongly; until it has it, it stays there. */
const ASKS = 0.2;
/** …and with its turn it's at once this strong: a quarter counts as clearly seen. */
const SEEN = 0.26;
/** Over the edge it waits fainter than that, and so does one that finds the view full. */
const FAINT = 0.08;
/** One that has its turn fades in over this long, wherever it comes from. */
const COMES_MS = 260;
/** One that made way for another comes back once it has been clear of it for so long: at once, it blinked. */
const BACK_AFTER_MS = 400;
/** Panned further than this, what lies ahead is composed anew. */
const PANNED = 14;
/** To each side it composes this far. */
const BESIDE = 260;
const BESIDE_STEP = 30;
const SIDES = [
  { x: 1, y: 0 },
  { x: -1, y: 0 },
  { x: 0, y: 1 },
  { x: 0, y: -1 },
];
/** Scrolled further than this since it rested, the spares go. */
const SCROLLED = 6;
/** This much further on a view should be well covered, on both sides of the middle… */
const GROWS = 200;
/** …by one that's grown to this share of what carries a view by then (Rules.carries), or, if none fits, to the next. */
const GROWN = [1.3, 1, 0.7];
/** Two images are of about one size when neither covers this many times what the other does, when both carry a view
 *  (Rules.carries), or when both are small, whatever their sizes… */
const ALIKE = 2.8;
/** …under this share of Rules.anchor: 13% of the screen's height on a laptop, 10% on a phone. */
const TINY = 0.65;
/** …and side by side when less than this lies between them, in halves of the screen's height. */
const NEXT_TO = 1.3;
/** …or this little in a row of three, once dragged. */
const IN_A_ROW = 0.75;
/** One never makes three of those for longer than this many looks (LOOK). */
const CROWDS = 2;
/** A side covered less than this, as a share of the screen, is empty. */
const BARE = 0.005;
/** A drag's landing is composed again when it turns out to lie this much elsewhere (closer, what's there still does: at
 *  14 all of it was thrown away as the glide ended, just as the scroll set off)… */
const LANDS_ELSEWHERE = 60;
/** Where a drag lands the view covers at least this share of the screen (furnish). */
const LANDS_ON = 0.13;
/** …by images that are still there this much scroll further on. */
const ENDURES = 90;
/** What holds the middle along a drag is at least this tall, as a share of Rules.anchor: 26% of the screen on a laptop. */
const HOLDS = 1.3;
/** From this deep on an image may come up where it stands, out of the distance. */
const EMERGES = 420;
/** Covering less of the screen than this, a view hardly holds anything: what it needs doesn't wait its turn, but this
 *  long after the last. */
const SCANT = 0.08;
const NEEDED_AFTER_MS = 120;
/** …or this long just after a drag: three and four came together as it was scrolled on. */
const DRAGGED_AFTER_MS = 250;
const DRAGGED_MS = 2000;
/** One this tall fills an empty side (a share of what carries a view). */
const FILLS = 0.4;
/** A side empty for this long gets one. */
const EMPTY_AFTER_MS = 150;
/** An image that will be in sight this much further on needs its picture by now: at the top speed that's 0.3 seconds. */
const SOON = [0, 40, 80, 120, 160];
/** How many it tries for each place. */
const TRIES = 110;
/** …and the best few of them get a closer look. */
const KEEPS = 6;
/** This far out an image stands by the screen's edge (at 1). */
const OUTER = 0.7;
/** How much worse it is to pass behind another, wholly hidden. */
const BEHIND_COSTS = 1.5;
/** …and it only does so in passing, for this many looks (LOOK): longer, the two went along together, as if stuck. */
const PASSES = 8;
/** What it remembers of the images it placed, so the next ones differ. */
const REMEMBERS = 16;
/** A picture comes again when all others there have been shown since, and never within so many images. */
const LEAST_APART = 25;
/** Depths tried between where an image would best land and where it was (landing). */
const LANDINGS = 12;
const MOST_RUNS = 4000;
/** One that's asked to make way fades over this long, and is back over that long (scene.tsx: MAKES_WAY_MS, FADE_MS). */
const STEPS_BACK_MS = 100;
const STEPS_UP_MS = 79;
/** An image that opens is clearly seen from this far on its way, at two fifths of its size. */
const HALF_OPEN = 0.43;
/** Smaller than this share of the screen's height it's a dot. */
const A_DOT = 0.025;
/** One that lets two others go first opens at this much of its pace. */
const SLOWER = 0.2;
/** Less of it than this on screen as it slides in over the edge: it's there at once. */
const SLIVER = 0.4;
/** The splash's image (scene.tsx, SplashPlane) is as good as gone from this deep, and no photo lies in its way until then. */
const SPLASH_GONE = 460;
/** Two that rest one over the other drift apart over this long, to this far between them (in halves of the screen's height)… */
const PARTS_MS = 900;
const PARTED = 0.03;
/** …and no farther than this; where there's no room for that, the farther one goes. */
const PARTS_WITHIN = 0.7;
const PARTS_EVERY_MS = 60;

/** Where along the scroll several images come together, which arrangement it is, and which way round. */
type Gathering = {
  at: number;
  pick: number;
  flipX: number;
  flipY: number;
  /** One of the families, not of the scenes. */
  family: boolean;
};

/** One image of it, still without its picture. */
type Member = Spot & { depth: number; among?: number[] };

type Sample = {
  /** How far along the way. */
  at: number;
  boxes: { run: Run; box: Box; close: number }[];
  /** How many of them count as in view as the gallery rests… */
  n: number;
  /** …and while it moves, those still in the fog too. */
  moving: number;
  want: number;
  middle: boolean;
  large: boolean;
  smallest: number;
  tallest: number;
  /** Whether one of them is solid, not half in the fog. */
  solid: boolean;
  /** Whether one stands by the left or the right edge. */
  outer: boolean;
  /** How many stand in each third across (down, on a phone). */
  thirds: [number, number, number];
};

/** The site's own look, scenes, families, or scenes and families in turn (look.ts). */
export type Kind = "site" | "b" | "c" | "mix";

export class Composer {
  runs: Run[] = [];
  scroll = 0;
  /**
   * Seen at a place the gallery was dragged away from: they go on through depth, and are there again as it's dragged
   * back (wakes), but take no part meanwhile. Until 25 Dec they did, and crowded each new place out, more with every drag.
   */
  private asleep: Run[] = [];
  /** Changes whenever images are added or dropped. */
  version = 0;
  private near: Run[] = [];
  /** How many spares there are, and the scroll they were put there at. */
  private spares = 0;
  /** The way it last scrolled. */
  private heading: 1 | -1 = 1;
  /** Where the view is now, while what's composed is for where a drag lands: nothing near may be put in its sight. */
  private inSightOf: Eye | null = null;
  private restedAt = 0;
  private shape: { halfX: number; halfY: number } | null = null;
  private side = 0;
  private kind: Kind;
  private atOnce: AtOnce;
  private turns: { ms: number; apart: number; within: readonly [number, number] };
  /** The points where a scene or a family comes together, and which one it is (scenes.ts). */
  private points = new Map<number, Gathering>();
  private last: number[] = [];
  /** The scene or family being put together, an image at a time (build). */
  private group: {
    scroll: 1 | -1;
    /** Where it comes together, in units of scroll that way. */
    at: number;
    point: Gathering;
    members: Member[] | null;
    next: number;
    placed: number;
    tries: number;
    before: { shownAt: Map<number, number>; memory: Composer["memory"]; thirds: number[]; ids: number } | null;
  } | null = null;
  /** When the last three came into sight, the latest first, and how many are here. */
  private arrived = [Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY];
  private here = 0;
  /** Since when the gallery has rested, by the clock `look` is given. */
  private restsSince: number | null = null;
  /** The view goes sideways, and nothing moves in depth to speak of. */
  private panning = false;
  /** When it was last dragged. */
  private dragged = Number.NEGATIVE_INFINITY;
  /** It moves sideways, scrolled or not; and where it was a frame ago. */
  private glides = false;
  private was: { x: number; y: number } | null = null;
  /** How images come into sight, if not as they always did (come.ts); and how far the gallery moved through depth this frame. */
  private way: Coming | null;
  private stride = 0;
  /** The splash's image, which shrinks away through the middle as the gallery is first scrolled. */
  private splash: Run | null = null;
  private splashAt = 0;
  /** When it last looked for two that rest one over the other (parts). */
  private partedAt = 0;
  private partsAt = 0;
  /** When the last two were half open, the latest first (Way.queue). */
  private opened = [Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY];
  /** It has been dragged: until then nothing here changes how it scrolls. */
  private landed = false;
  /** Since when nothing has held the middle, not counting pans. */
  private bareSince: number | null = null;
  /** Which side of the middle is empty now (-1 or 1), if one is, and since when; and whether hardly anything is covered. */
  private empty = 0;
  private emptySince: number | null = null;
  private scant = false;
  /** One holds the middle, and there's no other. */
  private alone = false;
  /** One missed its turn: what's just ahead is composed again, without it. */
  private missed = false;
  private time = 0;
  private began: number | null = null;
  private nextId = 1;
  private random: () => number;
  /** Composed up to here, going down and going up, in units of scroll. */
  private done = { down: 0, up: 0 };
  private from: { x: number; y: number } | null = null;
  private memory: { x: number; y: number; h: number; side: number; size: Size }[] = [];
  private shownAt = new Map<number, number>();
  private shownCount = 0;
  /** The pictures of the images near enough to meet a new one. */
  private pictures = new Set<number>();
  private thirds = [0, 0, 0];
  private plan = new Map<number, { from: number; to: number; images: number; heart: Gathering | null }>();

  private shapes: Shape[];
  private rules: Rules;
  private asked: Rules | null = null;
  /** Whether a new image may take this picture: only one that's there, while there are any (draw). */
  private loaded: (picture: number) => boolean;
  /** Whether a picture has come, so an image can show it. */
  private hasCome: (picture: number) => boolean;

  constructor(
    shapes: Shape[],
    rules: Rules,
    seed: number,
    loaded: (picture: number) => boolean = () => true,
    look: Kind = "site",
    hasCome: (picture: number) => boolean = () => true,
    atOnce: AtOnce = 3,
    come: keyof typeof WAYS | null = null
  ) {
    this.kind = look;
    this.atOnce = atOnce;
    this.turns = TURNS[atOnce];
    seeTo(fogOf(look));
    this.way = come && look !== "site" ? WAYS[come] : null;
    if (this.way) seeWay(this.way);
    this.shapes = shapes;
    this.rules = this.wider(rules);
    this.loaded = loaded;
    this.hasCome = hasCome;
    let a = seed >>> 0;
    this.random = () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /** Another kind of screen: what nobody has seen yet is composed for it. */
  setRules(rules: Rules) {
    if (rules === this.asked) return;
    this.rules = this.wider(rules);
    this.from = null;
  }

  private wider(rules: Rules): Rules {
    this.asked = rules;
    if (!this.way) return rules;
    this.turns = { ...this.turns, ms: this.way.turn[rules.tall ? 1 : 0], within: this.way.within[rules.tall ? 1 : 0] };
    return { ...rules, most: rules.most + this.way.more, covers: this.way.covers?.[rules.tall ? 1 : 0] ?? rules.covers };
  }

  /** The splash's image: this deep and this large, in the middle. Null once it's out of the way, or never came. */
  splashes(depth: number | null, height = 0, width = 0) {
    if (depth === null) {
      if (!this.splash) return;
      this.splash = null;
      this.done = { down: this.scroll, up: -this.scroll };
      return;
    }
    if (!this.way || (this.runs.length && !this.splash)) return;
    this.splashAt = depth;
    const its = { id: 0, key: "splash", x: 0, y: 0, depth, height, width, picture: -1, gone: 0, whole: 1, seen: true };
    this.splash = { ...its, size: "large", clear: 1, here: true, on: true, inside: true, middle: true, out: false, spare: false };
  }

  private between(lo: number, hi: number) {
    return lo + (hi - lo) * this.random();
  }

  /** Whether it goes away on a scroll down: the side of the screen's middle it's on (scene.tsx, comesCloser). */
  private away(run: { x: number; y: number }, eye: Eye) {
    if (run === this.splash) return true;
    return eye.halfY > eye.halfX ? run.y >= eye.y : run.x >= eye.x;
  }

  /** Every frame: the images move through depth, each its own way. */
  move(by: number, eye: Eye) {
    this.stride = Math.abs(by);
    if (!by) return;
    this.scroll += by;
    if (this.splash) this.splash.depth += by;
    const tall = eye.halfY > eye.halfX;
    for (const runs of [this.runs, this.asleep])
      for (const run of runs) run.depth += (tall ? run.y >= eye.y : run.x >= eye.x) ? by : -by;
  }

  /**
   * Marks what can be seen now: those stay. And where a pan slides one over
   * another, the farther makes way: it's gone by the time they touch.
   */
  look(eye: Eye, now: number, resting = false, held: Run | null = null, panning = false) {
    this.panning = panning;
    this.time = now;
    if (panning) this.dragged = now;
    this.glides = this.landed && this.was !== null && Math.hypot(eye.x - this.was.x, eye.y - this.was.y) > 0.15;
    this.was = { x: eye.x, y: eye.y };
    this.restsSince = resting ? (this.restsSince ?? now) : null;
    this.began ??= now;
    if (this.splash && (this.splash.depth > SPLASH_GONE + 60 || this.splash.depth < 0)) this.splashes(null);
    const shown: { run: Run; box: Box }[] = [];
    this.here = 0;
    for (const run of this.runs) {
      run.on = run.depth > run.gone && this.shows(run, run.depth, eye);
      if (!run.on) {
        if (run.here && run.depth <= run.gone) run.flewBy = { at: now, away: this.away(run, eye) };
        run.clear = 1;
        run.here = false;
        run.out = false;
        run.rose = undefined;
        run.gaveWay = undefined;
        run.faded = undefined;
        continue;
      }
      // Turned round as it flew past, by the middle line and not by the scroll, it doesn't come straight back: it blinked.
      if (run.flewBy) {
        if (this.away(run, eye) !== run.flewBy.away) run.gaveWay = run.flewBy.at;
        run.flewBy = undefined;
      }
      if (run.here) {
        this.here++;
        run.from = { x: eye.x, y: eye.y };
      }
      const box = this.box(run, run.depth, eye.x, eye.y, eye);
      run.inside = Math.abs(box.x) + box.w < 0.94 && Math.abs(box.y) + box.h < 0.94;
      run.middle = inMiddle(box);
      if (this.way) {
        run.recedes = this.away(run, eye) === this.heading > 0;
        const across = Math.min(1, box.x + box.w) - Math.max(-1, box.x - box.w);
        const along = Math.min(1, box.y + box.h) - Math.max(-1, box.y - box.h);
        run.shown = (across * along) / (4 * box.w * box.h);
      }
      run.side = (eye.halfY > eye.halfX ? -box.y : box.x) < 0 ? -1 : 1;
      run.small = box.h < FILLS * this.rules.carries;
      // Back in the fog it can come out of it again.
      if (run.depth > FOCUS) run.out = false;
      if (run.out) continue;
      shown.push({ run, box });
    }
    // The one under the cursor is in front of all others. Those that already made way stay
    // behind until they're clear, or two at one depth would swap back and forth.
    const rank = (run: Run) => (run === held ? 0 : run.fills ? 3 : run.here && run.clear >= 0.5 ? 1 : 2);
    shown.sort((a, b) => rank(a.run) - rank(b.run) || a.run.depth - b.run.depth);
    for (let i = 0; i < shown.length; i++) {
      const { run, box } = shown[i];
      let clear = 1;
      for (let j = 0; j < i; j++) {
        const { run: other, box: o } = shown[j];
        if (other.clear < 0.5 || (run.fills && !other.here && other.depth > FOCUS)) continue;
        // Well behind it, it may pass there. Both in sight already, it stays till they're nearly at one depth: the one
        // behind was gone in a blink as they drew closer.
        const { behind } = this.rules;
        const apart = behind * (run.here && other.here ? 0.82 : 0.94);
        // (With `parts`, not in the distance: one on its way out goes as it's covered, and one on its way in waits for room.)
        // Where nothing fades, one that's there stays there: covered for a moment, it was gone and back in a fifth of a second.
        if (this.way?.parts && this.way.opens && run.here && run.depth > FOCUS) continue;
        const passes = !this.way?.parts || run.depth < FOCUS || (run.here && !run.recedes);
        if (passes && behind && Math.max(run.depth, other.depth) > apart * Math.min(run.depth, other.depth)) continue;
        const across = ((Math.abs(box.x - o.x) - box.w - o.w) * eye.halfX) / eye.halfY / 2;
        const along = (Math.abs(box.y - o.y) - box.h - o.h) / 2;
        clear = Math.min(clear, clamp((Math.max(across, along) - TOUCHING) / (this.rules.air * 0.8 - TOUCHING), 0, 1));
      }
      run.clear = clear;
      if (clear < 0.5 && (run.here || run.gaveWay !== undefined)) run.gaveWay = now;
      if (clear < 0.1 && run.here && run.depth < (panning ? FOCUS : SOLID)) run.out = true;
    }
    if (this.way?.parts) this.parts(eye, now, resting && !panning, held);
    // One whose picture is still on its way counts: as a visit starts, others came up beside it until the view was full.
    const there = shown.filter(({ run }) => (run.here || !this.hasCome(run.picture)) && run.clear > 0.5 && run.depth < FOCUS);
    const filled = there.some(({ run }) => run.middle) || this.splashHolds();
    // Nor should it be down to a single image, or to two small ones (a hard swipe gets ahead of what was composed).
    this.alone = filled && (there.length < 2 || (there.length < 3 && there.every(({ box }) => box.h < this.rules.carries)));
    this.bareSince = filled && !this.alone ? null : (this.bareSince ?? now);
    if (this.kind === "site") return;
    const [one, other] = this.halves({ boxes: there.map(({ run, box }) => ({ run, box, close: 1 / run.depth })) }, eye);
    const empty = one < BARE ? -1 : other < BARE ? 1 : 0;
    if (!empty || empty !== this.empty) this.emptySince = empty ? now : null;
    this.empty = empty;
    this.scant = one + other < SCANT;
  }

  /**
   * How strongly an image may show this frame. They arrive one after another:
   * images left at two places can come back at one moment, a rest puts several
   * out of sight in the fog that the next scroll brings back, pictures finish
   * loading together. Asked as its strength on screen reaches what can be clearly
   * seen, so its turn and its coming into sight are one moment (asked by its
   * place, or its strength to be, some were seen 200ms later, together with
   * others). Nor is one let into a view that's full.
   */
  show(run: Run, strength: number, wish: number) {
    const now = this.time;
    if (!run.on || run.out) {
      if (run.here) this.here--;
      run.here = false;
      // Past the fog's end it's still fading (scene.tsx eases it): cut off there, every image that left blinked out.
      return run.on || (this.kind !== "site" && run.depth > FOCUS) ? strength : 0;
    }
    if (run.here) {
      // Gone. (Not while a project is open: dark, but still here as it closes.)
      if (strength < 0.04 && wish < 0.2) {
        run.faded = now;
        run.here = false;
        this.here--;
      }
      return this.kind === "site" ? strength : Math.min(strength, eased((now - (run.came ?? 0)) / COMES_MS));
    }
    // One put to the side for a pan was only looked at for that: scrolled instead, it doesn't come in (compose drops it).
    if (this.aside(run) && Math.abs(this.scroll - this.restedAt) > 0.01) return 0;
    const starting = now - (this.began ?? now) < 300;
    const full = this.here >= this.rules.most;
    // Out of the fog it asks as it gets there; over the edge, where it would be all there at once, right away.
    const inFog = !this.panning && run.depth > SOLID;
    const slowly = inFog || run.rose !== undefined;
    const back = run.gaveWay !== undefined && now - run.gaveWay < BACK_AFTER_MS;
    if (this.kind !== "site") return this.unseen(run, strength, wish, { starting, full, inFog, back });
    // Seen before, or just made way, and inside the window by now: it waits out of sight and comes in a
    // moment late: scrolling back, the same images are there again. Pale, it stood there like a ghost
    // for as long as the view was full.
    if (!starting && !run.rose && run.inside && !inFog && (run.seen || back)) {
      if (back || full || this.waits(now, run) || wish < ASKS) return 0;
      return this.comes(run, strength);
    }
    if (back || (run.faded !== undefined && now - run.faded < BACK_AFTER_MS)) return Math.min(strength, FAINT);
    if (strength <= (full || !slowly ? FAINT : ASKS)) return strength;
    // It didn't have its turn over the edge and is inside by now: it stays out for this pass. (In a pan it
    // can only come over the edge; else out of the fog too, or from the camera.)
    if (!starting && !run.rose && run.inside && !inFog && (this.panning || run.depth > run.whole * 1.15)) {
      run.out = true;
      this.missed = true;
      return FAINT;
    }
    if (full) return FAINT;
    if (!starting && this.waits(now, run)) return slowly ? ASKS : FAINT;
    return this.comes(run, strength);
  }

  /**
   * The same for scenes and families, where nothing waits in sight (25 Dec; the owner: "there's a lot of
   * flickering"): one stood there pale until its turn, was gone in a frame as it missed it, and came back whole.
   * It stays out of sight until it may come, and then fades in (COMES_MS), from the fog, the edge or the camera alike.
   */
  private unseen(
    run: Run,
    strength: number,
    wish: number,
    view: { starting: boolean; full: boolean; inFog: boolean; back: boolean }
  ) {
    if (view.back || (run.faded !== undefined && this.time - run.faded < BACK_AFTER_MS)) return 0;
    if (wish < ASKS || view.full) return 0;
    // Too late to come in: it's in plain sight by now, and nobody has seen it there before.
    // One the view needs, with a side empty or hardly anything there, comes at once, late or not.
    const lacks = this.scant || (this.empty !== 0 && run.side === this.empty);
    const wait = this.time - this.dragged < DRAGGED_MS ? DRAGGED_AFTER_MS : NEEDED_AFTER_MS;
    const needed = lacks && !run.small && this.time - this.arrived[0] > wait;
    const late = !needed && !run.emerges && !view.starting && !run.rose && run.inside && !view.inFog && !run.seen;
    if (late && (this.panning || run.depth > run.whole * 1.15)) {
      run.out = true;
      this.missed = true;
      return 0;
    }
    // Dragged in over the edge it comes with the drag: held back, it came up in the middle of the window.
    const slidesIn = (this.panning || this.glides) && !run.inside;
    if (!view.starting && !slidesIn && !needed && this.waits(this.time, run)) return 0;
    run.came = this.time;
    this.comes(run, strength);
    return 0;
  }

  /**
   * With a way to come in (come.ts): how strongly an image shows, and how large it is by its own size. How far it has
   * come follows the depth it travels, not the clock, so nothing blinks as the scroll slows or turns: it comes from the
   * far end in step with its depth, one let in late or from the camera from nothing over `over`, and one that goes away
   * is gone by the far end. `near` is what the camera's side leaves of it, `rest` 1 as nothing moves through depth.
   */
  coming(run: Run, near: number, rest: number, ms: number, halfY: number): { strength: number; size: number } {
    const way = this.way as Coming;
    const at = clamp((way.far - run.depth) / (way.far - way.full), 0, 1);
    const still = rest > 0.5;
    const covered = way.parts && run.depth > FOCUS && run.clear < 0.5;
    const off = !run.on || run.out || covered;
    const to = off ? 0 : run.clear;
    const room = run.room ?? 1;
    run.room =
      to < room ? Math.max(to, room * Math.exp(-ms / STEPS_BACK_MS)) : room + (to - room) * (1 - Math.exp(-ms / STEPS_UP_MS));
    // As it comes up in an empty middle (rise): it only counts as such for a moment.
    this.rising(run);
    if (off) {
      const faded = !run.on || run.room < 0.02;
      if (run.here && (!covered || faded)) {
        this.here--;
        run.here = false;
      }
      if (faded) run.come = 0;
    } else if (!run.here) {
      run.come = 0;
      run.settles = undefined;
      const deep = still ? run.depth >= FOCUS : at <= 0 || (run.recedes && run.depth > way.full && (run.shown ?? 1) > SLIVER);
      if (deep || near < ASKS) return { strength: 0, size: 1 };
      if (this.aside(run) && Math.abs(this.scroll - this.restedAt) > 0.01) return { strength: 0, size: 1 };
      // Large and near, never seen before: not until it's farther off.
      const waits = way.first > 0 && !run.seen && !!run.recedes && !!run.inside;
      if (waits && run.height / (2 * run.depth * halfY) > way.first) return { strength: 0, size: 1 };
      const back = run.gaveWay !== undefined && this.time - run.gaveWay < BACK_AFTER_MS;
      const known = run.seen;
      const inFog = waits || (!this.panning && run.depth > SOLID);
      this.unseen(run, 1, 1, {
        starting: this.time - (this.began ?? this.time) < 300,
        full: this.here >= this.rules.most,
        inFog,
        back,
      });
      if (!run.here) return { strength: 0, size: 1 };
      // Sliding in over the screen's edge it's there at once.
      if ((run.recedes || this.panning || this.glides) && (run.shown ?? 1) < SLIVER) run.come = still ? 1 : at;
      if (still) run.settles = 1;
      run.slides = way.slides > 0 && (this.panning || this.glides) && (run.shown ?? 1) < 0.9;
      run.nearby = !!run.recedes;
      // Back from behind the camera, where it was a moment ago.
      if (way.returns && run.nearby && known && run.depth < 1.3 * run.whole) run.come = 1;
    } else {
      let come = run.come ?? 0;
      if (still) {
        // Nothing stands there pale: it's all there after a while, or gone if it was on its way out, and stays so.
        run.settles ??= run.depth > FOCUS && come < (run.recedes ? 0.4 : 0.15) ? 0 : 1;
        come = clamp(come + (run.settles ? ms : -ms) / (run.slides ? way.slides : way.rests), 0, 1);
      } else {
        run.settles = undefined;
        if (run.recedes && run.depth > way.leaves)
          come *= clamp((way.gone - run.depth) / Math.max(1, way.gone - run.depth + this.stride), 0, 1);
        else {
          // One from the camera goes on to be all there, however deep it is by then.
          const to = run.nearby ? 1 : at;
          const over = run.nearby ? way.nearby : run.depth < way.full ? way.overNear : way.over;
          const steady = !way.steady ? 0 : run.slides ? way.slides : run.depth < way.full ? way.rests : run.recedes ? 0 : way.steady;
          const step = Math.max(this.stride / over, steady ? ms / steady : 0);
          if (come < to) come = Math.min(to, come + step);
        }
      }
      // A large one takes its time, however fast the scroll: near the camera it was there in a tenth of a second.
      const from = run.come ?? 0;
      if (way.large && come > from && run.height / (2 * run.depth * halfY) > way.large) come = Math.min(come, from + ms / way.calmly);
      // Not a third at once: while two have only just opened, one that isn't half open yet takes its time (but not as a dot).
      const queue = way.queue[this.rules.tall ? 1 : 0];
      const dot = (run.height * eased(from)) / (2 * run.depth * halfY) < A_DOT;
      if (queue && come > from && !dot && from < HALF_OPEN && this.time - this.opened[1] < queue)
        come = from + (come - from) * SLOWER;
      run.come = come;
      if (come <= 0.004 && (still || run.recedes)) {
        run.here = false;
        this.here--;
      }
    }
    const come = run.come ?? 0;
    if (come >= HALF_OPEN && !run.opened) this.opened = [this.time, this.opened[0]];
    run.opened = come >= HALF_OPEN;
    if (way.opens) return { strength: come > 0 ? run.room : 0, size: eased(come) };
    return { strength: come ** way.fainter * run.room, size: 1 };
  }

  /**
   * Photos may pass over each other, but none rests there (25 Dec; the owner: "I don't mind overlapping, but at one point
   * they gotta separate"): two dark ones lay over each other for 21 seconds. As the gallery comes to rest the farther one
   * drifts off to the nearest free place, and stays there: scrolled back, it's where it was last seen.
   */
  private parts(eye: Eye, now: number, resting: boolean, held: Run | null) {
    // Not while a project is open: nothing is looked at then, and it would jump as it's closed.
    const passed = Math.min(50, now - this.partsAt);
    this.partsAt = now;
    for (const run of this.runs) {
      if (!run.drift) continue;
      run.drift.ms += passed;
      const done = eased(run.drift.ms / (this.way?.drifts ?? PARTS_MS));
      run.x += run.drift.x * (done - run.drift.done);
      run.y += run.drift.y * (done - run.drift.done);
      run.drift.done = done;
      if (done >= 1) run.drift = undefined;
    }
    if (!resting || now - this.partedAt < PARTS_EVERY_MS) return;
    this.partedAt = now;
    const there = this.runs.filter((run) => run.on && run.here && !run.out && run.clear > 0.5 && run.settles !== 0);
    // Where each will be, in halves of the screen's height.
    const spot = (run: Run) => {
      const left = run.drift ? 1 - run.drift.done : 0;
      const k = 1 / (run.depth * eye.halfY);
      return {
        x: (run.x + (run.drift?.x ?? 0) * left - eye.x) * k,
        y: (run.y + (run.drift?.y ?? 0) * left - eye.y) * k,
        w: (run.width / 2) * k,
        h: (run.height / 2) * k,
      };
    };
    // The cursor's lean moves them against each other a little (PARALLAX_AMOUNT).
    const gap = (a: Box, b: Box, deepA: number, deepB: number) =>
      Math.max(Math.abs(a.x - b.x) - a.w - b.w, Math.abs(a.y - b.y) - a.h - b.h) - (8 * Math.abs(1 / deepA - 1 / deepB)) / eye.halfY;
    const wide = eye.halfX / eye.halfY;
    const tall = wide < 1;
    for (const far of [...there].sort((a, b) => b.depth - a.depth)) {
      if (far.drift) continue;
      const its = spot(far);
      const over = there.find((run) => run !== far && run.depth <= far.depth && gap(its, spot(run), far.depth, run.depth) < 0);
      if (!over) continue;
      const free = (run: Run) => {
        const from = spot(run);
        const others = there.filter((other) => other !== run).map((other) => ({ box: spot(other), depth: other.depth }));
        for (let r = 0.03; r <= PARTS_WITHIN; r += 0.03)
          for (let k = 0; k < 16; k++) {
            const x = r * Math.cos((k * Math.PI) / 8);
            const y = r * Math.sin((k * Math.PI) / 8);
            const to = { ...from, x: from.x + x, y: from.y + y };
            // It stays on its side of the middle, or it would turn round, and in the window.
            if (tall ? to.y * from.y < 0 : to.x * from.x < 0) continue;
            if (Math.abs(to.x) > Math.max(wide * 0.95, Math.abs(from.x)) || Math.abs(to.y) > Math.max(0.95, Math.abs(from.y))) continue;
            if (!others.every((other) => gap(to, other.box, run.depth, other.depth) > PARTED)) continue;
            const deep = run.depth * eye.halfY;
            if (this.splash && this.inSplashWay({ ...run, x: run.x + x * deep, y: run.y + y * deep }, eye)) continue;
            return { x, y };
          }
        return null;
      };
      // The one under the cursor stays where it is.
      const [first, second] = far === held ? [over, far] : [far, over];
      const mover = [first, second].find((run) => run !== held && !run.drift && free(run));
      const to = mover && free(mover);
      if (mover && to) {
        const k = mover.depth * eye.halfY;
        mover.drift = { x: to.x * k, y: to.y * k, ms: 0, done: 0 };
      } else if (!over.drift && far !== held) {
        // No room anywhere: in the distance it fades away slowly, nearer it steps back.
        if (far.depth > FOCUS) far.settles = 0;
        else far.out = true;
      }
    }
  }

  /** The splash's image is in the middle, and holds it. */
  private splashHolds() {
    return !!this.splash && this.splash.depth < SPLASH_GONE - 60;
  }

  /** Whether the splash's image would run into this one as it shrinks away, from half the screen on till it's gone. */
  private inSplashWay(run: Run, eye: Eye) {
    const { splash } = this;
    if (!splash) return false;
    const way = this.away(run, eye) ? 1 : -1;
    for (let deep = Math.max(2 * this.splashAt, splash.depth); deep < SPLASH_GONE; deep += 8) {
      const depth = run.depth + way * (deep - splash.depth);
      if (depth < run.gone || depth > SEES) continue;
      const a = this.box(run, depth, eye.x, eye.y, eye);
      const b = this.box(splash, deep, eye.x, eye.y, eye);
      if (Math.abs(a.x - b.x) < a.w + b.w + 0.03 && Math.abs(a.y - b.y) < a.h + b.h + 0.03) return true;
    }
    return false;
  }

  /** Beside another that goes the same way, and nearly as deep: they'd come in as one (come.ts, between). */
  private together(run: Run, eye: Eye) {
    const away = this.away(run, eye);
    const between = this.way?.between[this.rules.tall ? 1 : 0] ?? 0;
    return this.near.some((other) => {
      const apart = other.depth - run.depth;
      if (other === this.splash || Math.abs(apart) >= between || this.away(other, eye) !== away || this.aside(other))
        return false;
      const a = this.box(run, FOCUS, eye.x, eye.y, eye);
      const b = this.box(other, FOCUS + apart, eye.x, eye.y, eye);
      const gapX = (Math.abs(a.x - b.x) - a.w - b.w) * eye.halfX;
      const gapY = (Math.abs(a.y - b.y) - a.h - b.h) * eye.halfY;
      return Math.max(gapX, gapY) < IN_A_ROW * eye.halfY;
    });
  }

  /** Others came into sight only just now: the next one waits its turn. */
  private waits(now: number, run: Run) {
    const { atOnce, arrived } = this;
    const { ms } = this.turns;
    if (now - arrived[atOnce - 1] >= ms) return false;
    // Not for so long while there's one image left in view, or none, or while nothing holds the middle and it would:
    // then one more may come. After a drag, or as the scroll turned, those the view needed stood in line, pale.
    const hurries = this.kind !== "site" && atOnce < 3 && (this.here < 2 || (this.bareSince !== null && !!run?.middle));
    return !hurries || now - arrived[atOnce - 1] < 0.45 * ms || now - arrived[atOnce] < ms;
  }

  /** It has its turn. From this frame on it's clearly seen, out of the fog and over the edge alike. */
  private comes(run: Run, strength: number) {
    run.here = true;
    run.seen = true;
    this.here++;
    this.arrived = [this.time, this.arrived[0], this.arrived[1]];
    return Math.max(strength, SEEN);
  }

  /**
   * How deep an image coming home from its project lands: as near to `wish` as it
   * can from its own depth without lying over another, with the view centred on it.
   * Brought nearer onto another's depth, one of the two had to make way (look),
   * and the image vanished as it landed.
   */
  landing(run: Run, wish: number, eye: Eye) {
    const over = { ...eye, x: run.x, y: run.y };
    const { behind, air } = this.rules;
    const free = (depth: number) => {
      const box = this.box(run, depth, over.x, over.y, over);
      return this.runs.every((other) => {
        if (other === run || other.out || other.depth <= other.gone || !this.shows(other, other.depth, over)) return true;
        const apart = behind * (other.here ? 0.82 : 0.94);
        if (behind && Math.max(depth, other.depth) > apart * Math.min(depth, other.depth)) return true;
        const o = this.box(other, other.depth, over.x, over.y, over);
        const across = ((Math.abs(box.x - o.x) - box.w - o.w) * over.halfX) / over.halfY / 2;
        const along = (Math.abs(box.y - o.y) - box.h - o.h) / 2;
        return Math.max(across, along) > air * 0.8;
      });
    };
    for (let k = 0; k < LANDINGS; k++) {
      const depth = wish + ((run.depth - wish) * k) / LANDINGS;
      if (free(depth)) return depth;
    }
    return run.depth;
  }

  /** How far one coming up in an empty middle has come (rise), from 0 to 1. */
  rising(run: Run) {
    if (!run.rose) return 1;
    const t = (this.time - run.rose.at) / run.rose.over;
    if (t < 1) return t * t * (3 - 2 * t);
    run.rose = undefined;
    return 1;
  }

  private box(run: Run, depth: number, x: number, y: number, eye: Eye): Box {
    return {
      x: (run.x - x) / (depth * eye.halfX),
      y: (run.y - y) / (depth * eye.halfY),
      w: run.width / 2 / (depth * eye.halfX),
      h: run.height / 2 / (depth * eye.halfY),
    };
  }

  private nearest(run: Run) {
    return (run.gone + run.whole) / 2;
  }

  private shows(run: Run, depth: number, eye: Eye, x = eye.x, y = eye.y) {
    if (depth < run.gone || depth > SEES) return false;
    const b = this.box(run, depth, x, y, eye);
    return Math.abs(b.x) - b.w < 1 && Math.abs(b.y) - b.h < 1;
  }

  /** Where an image is, this far along a way. */
  private along(run: Run, way: Way, at: number, eye: Eye): { depth: number; x: number; y: number } {
    if ("scroll" in way) return { depth: run.depth + (this.away(run, eye) ? 1 : -1) * way.scroll * at, x: eye.x, y: eye.y };
    return { depth: run.depth, x: eye.x + way.x * at, y: eye.y + way.y * at };
  }

  private place(scroll: number, x: number, y: number) {
    return scroll + 1.1 * x + 0.9 * y;
  }

  /** The nth point along the scroll where several images come together. */
  private point(n: number): Gathering {
    const known = this.points.get(n);
    if (known) return known;
    const near = n > 0 ? this.point(n - 1) : n < 0 ? this.point(n + 1) : null;
    const before = n > 1 ? this.point(n - 2) : n < -1 ? this.point(n + 2) : null;
    const family = this.kind === "c" || (this.kind === "mix" && n % 2 !== 0);
    const gap = this.kind === "b" ? this.between(560, 860) : this.kind === "c" ? this.between(400, 640) : this.between(480, 740);
    const many = this.arrangements(family);
    const was = (other: Gathering | null) => (other?.family === family ? other.pick : -1);
    let pick = Math.floor(this.random() * many);
    while (pick === was(near) || (many > 5 && pick === was(before))) pick = Math.floor(this.random() * many);
    const flip = () => (this.random() < 0.5 ? -1 : 1);
    const point = {
      at: near ? near.at + (n > 0 ? gap : -gap) : this.between(-40, 60),
      pick,
      flipX: flip(),
      flipY: flip(),
      family,
    };
    this.points.set(n, point);
    return point;
  }

  /** At the heart of a stretch, a scene of about as many images as it holds (scenes.ts); not one of the last few. */
  private heart(at: number, images: number): Gathering | null {
    if (this.kind !== "site") return null;
    const fit = this.scenes().flatMap((spots, i) =>
      Math.abs(spots.length - images) <= 1.3 && !this.last.includes(i) ? [i] : []
    );
    if (!fit.length) return null;
    const pick = fit[Math.floor(this.random() * fit.length)];
    this.last.push(pick);
    if (this.last.length > 3) this.last.shift();
    const flip = () => (this.random() < 0.5 ? -1 : 1);
    return { at, pick, flipX: flip(), flipY: flip(), family: false };
  }

  private arrangements(family: boolean) {
    return family ? FAMILIES.length : this.scenes().length;
  }

  private scenes() {
    return this.rules.tall ? SCENES_TALL : SCENES_WIDE;
  }

  /** The number of images this point of the gallery should hold: stretches of scroll, and across a pan too. */
  private want(scroll: number, x: number, y: number) {
    const s = this.place(scroll, x, y);
    let n = 0;
    let part = this.stretch(0);
    while (s >= part.to) part = this.stretch(++n);
    while (s < part.from) part = this.stretch(--n);
    return part.images;
  }

  private stretch(n: number): { from: number; to: number; images: number; heart: Gathering | null } {
    const known = this.plan.get(n);
    if (known) return known;
    const stretches = this.kind === "site" ? this.rules.stretches : this.rules.between;
    const next = n > 0 ? this.stretch(n - 1) : n < 0 ? this.stretch(n + 1) : null;
    // Never the same kind twice running.
    const kinds = stretches.filter((s) => s.images !== next?.images);
    let pick = this.random() * kinds.reduce((t, s) => t + s.share, 0);
    let kind = kinds[0];
    // A visit opens on a view that's neither the emptiest nor the fullest, its scene just come together.
    if (!next) {
      const middling = [...stretches].sort((a, b) => a.images - b.images).slice(1, -1);
      kind = middling[Math.floor(this.random() * middling.length)] ?? kind;
    } else {
      for (const s of kinds) {
        kind = s;
        pick -= s.share;
        if (pick <= 0) break;
      }
    }
    const length = this.between(kind.from, kind.to);
    const from = !next ? -length / 2 : n > 0 ? next.to : next.from - length;
    const part = { from, to: from + length, images: kind.images, heart: this.heart(from + length / 2, kind.images) };
    this.plan.set(n, part);
    return part;
  }

  /** Put to the side for a pan, and not there for a scroll: it's dropped then (show). */
  private aside(run: Run) {
    return run.spare && !run.seen && this.kind !== "site";
  }

  /** What the view holds, this far along a way. */
  private sample(way: Way, at: number, eye: Eye, spares = !("scroll" in way)): Sample {
    const boxes: Sample["boxes"] = [];
    let middle = false;
    let large = false;
    let smallest = 9;
    let tallest = 0;
    let solid = false;
    let outer = false;
    const thirds: [number, number, number] = [0, 0, 0];
    const tall = eye.halfY > eye.halfX;
    let n = 0;
    let moving = 0;
    for (const run of this.near) {
      if (run.out || (!spares && this.aside(run))) continue;
      const { depth, x, y } = this.along(run, way, at, eye);
      if (depth < this.nearest(run) * 0.92 || depth > (run === this.splash ? SPLASH_GONE : LOST + 12)) continue;
      const box = this.box(run, depth, x, y, eye);
      if (Math.abs(box.x) - box.w > 1 || Math.abs(box.y) - box.h > 1) continue;
      const counts = depth >= this.nearest(run) && depth < FOCUS;
      boxes.push({ run, box, close: 1 / depth });
      if (depth >= this.nearest(run) && depth < LOST) moving++;
      if (!counts) continue;
      n++;
      if (depth < SOLID) solid = true;
      thirds[thirdOf(tall ? -box.y : box.x)]++;
      if (Math.abs(box.x) > OUTER) outer = true;
      if (inMiddle(box)) middle = true;
      if (box.h > this.rules.large) large = true;
      smallest = Math.min(smallest, box.h);
      tallest = Math.max(tallest, box.h);
    }
    const s =
      "scroll" in way
        ? this.want(this.scroll + way.scroll * at, eye.x, eye.y)
        : this.want(this.scroll, eye.x + way.x * at, eye.y + way.y * at);
    return { at, boxes, n, moving, want: s, middle, large, smallest, tallest, solid, outer, thirds };
  }

  /** How much of the screen is covered, left and right of the middle (above and below it on a phone). */
  private halves(sample: Pick<Sample, "boxes">, eye: Eye): [number, number] {
    const tall = eye.halfY > eye.halfX;
    const share: [number, number] = [0, 0];
    for (const { box, close } of sample.boxes) {
      if (close * FOCUS < 1) continue;
      const [at, half, off, wide] = tall ? [-box.y, box.h, box.x, box.w] : [box.x, box.w, box.y, box.h];
      const across = Math.max(0, Math.min(1, off + wide) - Math.max(-1, off - wide)) / 4;
      share[0] += across * Math.max(0, Math.min(0, at + half) - Math.max(-1, at - half));
      share[1] += across * Math.max(0, Math.min(1, at + half) - Math.max(0, at - half));
    }
    return share;
  }

  /** Of all the images there are, those that could come into sight within what's composed ahead. */
  private gather(eye: Eye) {
    // As far as a scene's images may be placed (gatherings): beyond that, what came next didn't know of them.
    const far = this.kind === "site" ? LOST + AHEAD + 120 : 2 * LOST + AHEAD;
    const wide = LOST * eye.halfX + BESIDE + 60;
    const high = LOST * eye.halfY + BESIDE + 60;
    this.near = this.runs.filter(
      (run) =>
        run.depth > -far &&
        run.depth < far &&
        Math.abs(run.x - eye.x) - run.width / 2 < wide &&
        Math.abs(run.y - eye.y) - run.height / 2 < high
    );
    this.pictures = new Set(this.near.map((run) => run.picture));
    if (this.splash) this.near.push(this.splash);
  }

  /**
   * One about to come into sight whose picture hasn't come takes one that has
   * (25 Dec; the owner, scrolling as a visit began: "it was empty. Then, all of
   * a sudden, four of them came in at once"). They had their places and passed
   * through them unseen, until several pictures came together. It keeps to the
   * room composed for it, so it still covers nothing. Not while the gallery
   * rests: there its own is next in line.
   */
  private standIns(way: { scroll: 1 | -1 }, eye: Eye) {
    for (const run of this.near) {
      if (run.seen || run.here || this.hasCome(run.picture)) continue;
      if (!SOON.some((at) => this.shows(run, this.along(run, way, at, eye).depth, eye))) continue;
      const aspect = run.width / run.height;
      const { project } = this.shapes[run.picture];
      const together = this.kind === "c" || this.kind === "mix";
      let best = -1;
      let least = Number.POSITIVE_INFINITY;
      for (let i = 0; i < this.shapes.length; i++) {
        if (this.pictures.has(i) || !this.hasCome(i)) continue;
        const ago = this.shownCount - (this.shownAt.get(i) ?? Number.NEGATIVE_INFINITY);
        const cost =
          Math.abs(Math.log(this.shapes[i].aspect / aspect)) +
          0.6 * clamp(1 - ago / LEAST_APART, 0, 1) +
          (together && this.shapes[i].project !== project ? 0.3 : 0);
        if (cost >= least) continue;
        least = cost;
        best = i;
      }
      if (best < 0) return;
      this.pictures.delete(run.picture);
      this.shownAt.delete(run.picture);
      this.pictures.add(best);
      this.shownAt.set(best, ++this.shownCount);
      const its = this.shapes[best].aspect;
      if (its > aspect) run.height = run.width / its;
      else run.width = run.height * its;
      run.picture = best;
      run.key = `run-${run.id}-${best}`;
      this.version++;
    }
  }

  /** A picture for a new image: the one shown longest ago, of a handful, and one that's there already, so none is fetched in the middle of a scroll. */
  private draw() {
    let best = -1;
    let since = Number.POSITIVE_INFINITY;
    let unloaded = -1;
    for (let i = 0; i < 40; i++) {
      const picture = Math.floor(this.random() * this.shapes.length);
      if (this.pictures.has(picture)) continue;
      const shown = this.shownAt.get(picture) ?? Number.NEGATIVE_INFINITY;
      if (!this.loaded(picture)) {
        if (shown < 0) unloaded = picture;
        continue;
      }
      if (shown >= since) continue;
      since = shown;
      best = picture;
      if (shown < 0) break;
    }
    return since < this.shownCount - LEAST_APART ? best : unloaded;
  }

  /** Whether a picture was shown only just now, or could be seen together with itself. */
  private used(picture: number) {
    return this.pictures.has(picture) || (this.shownAt.get(picture) ?? Number.NEGATIVE_INFINITY) > this.shownCount - LEAST_APART;
  }

  /**
   * Composes what lies ahead, for at most this long (milliseconds). `going` is
   * where the view is heading, so that comes first.
   */
  compose(
    eye: Eye,
    going: { scroll: 1 | -1; x: number; y: number; still?: boolean; pace: number; to?: { x: number; y: number } },
    budget = 1.5,
    now: () => number = () => performance.now()
  ) {
    const started = now();
    const over = () => now() - started > budget;
    const pans = Math.hypot(going.x, going.y);
    // Before anything has come into sight the view may still take its shape: on a phone the first frame has the
    // laptop's field of view, and every visit opened on a scene half its size, huddled in the middle.
    if (this.shape && this.arrived[0] === Number.NEGATIVE_INFINITY && !this.sameShape(eye)) this.restart();
    if (!going.still) this.heading = going.scroll;
    if (this.kind !== "site" && this.from) {
      this.lands(eye, pans > 0 && going.to ? { ...eye, x: going.to.x, y: going.to.y } : eye, pans > 0, over);
      if (pans > 0) return;
    } else if (!this.from || Math.hypot(eye.x - this.from.x, eye.y - this.from.y) > PANNED) {
      const first = !this.from && !this.runs.length;
      this.from = { x: eye.x, y: eye.y };
      this.done = { down: this.scroll, up: -this.scroll };
      if (first) this.begin(eye);
      else this.panned(eye);
    }
    this.reshaped(eye);
    if (this.missed && pans === 0) {
      this.missed = false;
      this.done = { down: this.scroll, up: -this.scroll };
    }
    if (!this.spares || pans > 0) this.restedAt = this.scroll;
    if (this.spares && Math.abs(this.scroll - this.restedAt) > SCROLLED) this.dropSpares();
    this.gather(eye);
    if (!going.still) this.standIns({ scroll: going.scroll }, eye);
    // Panning: what comes over that edge. How the gallery scrolls from here is composed as the pan ends.
    if (pans > 0) {
      const way = { x: going.x / pans, y: going.y / pans };
      for (let i = 0; i < 3 && !over(); i++) if (!this.beside(way, eye)) break;
    }
    const far = pans > 0 ? 2 * STEP : AHEAD;
    for (const scroll of going.scroll > 0 ? ([1, -1] as const) : ([-1, 1] as const)) {
      while (this.ahead(scroll, eye, far)) if (over()) return;
    }
    if (pans > 0) {
      this.bareSince = null;
      return;
    }
    // At rest, or creeping along: nothing in the middle for a while, and one comes up there.
    // (So far off that it looks like any other coming out of the fog, it may at a scroll too.)
    if (
      going.pace < (this.kind === "site" ? SLOW : BRISK) &&
      this.bareSince !== null &&
      this.time - this.bareSince > RISES_AFTER_MS &&
      this.rise(eye)
    )
      return;
    // One side empty for a moment, and nothing on its way there: one comes up out of the distance. Not once it has rested.
    const rested = this.restsSince !== null && this.time - this.restsSince > 400;
    if (!rested && this.emptySince !== null && this.time - this.emptySince > EMPTY_AFTER_MS && this.rise(eye, this.empty)) {
      this.emptySince = this.time;
      return;
    }
    if (!going.still || Math.abs(this.scroll - this.restedAt) > 1) return;
    // At rest, something to each side, a side at a time.
    this.side = (this.side + 1) % SIDES.length;
    this.beside(SIDES[this.side], eye);
  }

  private sameShape(eye: Eye) {
    const { shape } = this;
    return !!shape && Math.abs(eye.halfX / shape.halfX - 1) < 0.01 && Math.abs(eye.halfY / shape.halfY - 1) < 0.01;
  }

  /** As if nothing had been composed yet. */
  private restart() {
    this.runs = [];
    this.asleep = [];
    this.near = [];
    this.memory = [];
    this.thirds = [0, 0, 0];
    this.shownAt.clear();
    this.plan.clear();
    this.points.clear();
    this.group = null;
    this.from = null;
    this.shape = null;
    this.spares = 0;
    this.version++;
  }

  /** The window changed shape. What's composed ahead is composed anew; what it now shows beside the old view is filled. */
  private reshaped(eye: Eye) {
    const was = this.shape;
    if (this.sameShape(eye)) return;
    this.shape = { halfX: eye.halfX, halfY: eye.halfY };
    if (!was) return;
    this.done = { down: this.scroll, up: -this.scroll };
    this.panned(eye);
    this.near = this.runs;
    const old = { ...eye, ...was };
    const wider = eye.halfX / was.halfX > 1.01 || eye.halfY / was.halfY > 1.01;
    for (let i = 0; wider && i < 4; i++) {
      const view = this.sample({ scroll: 1 }, 0, eye);
      // Fewer than it should hold, or a side with nothing on it.
      const bare = [-1, 1].filter((side) => !view.boxes.some((b) => b.box.x * side > 0.5));
      if (view.moving >= this.rules.most || (view.want - view.n < 0.5 && !bare.length)) return;
      const added = this.best(
        { scroll: 1 },
        0,
        eye,
        90,
        () => {
          const picture = this.pickFor(undefined);
          if (picture < 0) return null;
          const x = bare.length ? bare[0] * this.between(0.6, 0.95) : this.between(-0.95, 0.95);
          const spot = { x, y: this.between(-0.9, 0.9), h: this.between(this.rules.anchor * 0.6, this.rules.large) };
          // Where the old window didn't reach: there it may come up on the spot.
          const run = this.standing({ scroll: 1 }, 0, eye, spot, this.between(150, SOLID), picture, true);
          return run && this.shows(run, run.depth, old) ? null : run;
        },
        true
      );
      if (!added) return;
    }
  }

  /**
   * The view rests, or creeps along, with nothing in its middle, as it can after a
   * pan: one comes up there, out of the fog. It has to do for this view; what nobody has
   * seen yet and would cross it later makes way for it.
   */
  private rise(eye: Eye, side = 0): boolean {
    if (this.here >= this.rules.most) return false;
    const { sizes } = this.rules;
    const near = this.near;
    const trail = near.filter((run) => run.seen);
    // Only what can be seen is in the way.
    this.near = near.filter((run) => run === this.splash || (run.here && run.clear > 0.5));
    const added = this.best(
      { scroll: 1 },
      0,
      eye,
      180,
      () => {
        const picture = this.pickFor(undefined);
        if (picture < 0) return null;
        // Beside the one that's there, or in the middle.
        const reach = this.alone ? 0.7 : 0.36;
        if (side) {
          const tall = eye.halfY > eye.halfX;
          const out = side * this.between(0.25, 0.7);
          const off = this.between(-0.6, 0.6);
          const spot = { x: tall ? off : out, y: tall ? -out : off, h: this.between(0.45, 0.85) * this.rules.carries };
          return this.standing({ scroll: 1 }, 0, eye, spot, this.between(EMERGES - 20, SOLID - 10), picture, true);
        }
        const spot = {
          x: this.between(-reach, reach),
          y: this.between(-reach, reach),
          // Its size as if at 305 deep, where they came up first: as tall from farther off, it would dissolve in plain sight soon after.
          h: (this.between(sizes.small.from, sizes.medium.to) * 305) / (SOLID - 40),
        };
        return this.standing({ scroll: 1 }, 0, eye, spot, this.between(SOLID - 70, SOLID - 10), picture, true);
      },
      true,
      2 * LOOK,
      this.turns.apart,
      trail
    );
    this.near = near;
    if (!added) return false;
    const risen = this.runs[this.runs.length - 1];
    risen.fills = !this.clear(risen, eye, trail);
    risen.rose = { at: this.time, over: RISES_MS };
    // One at a time: until it's there the middle still counts as empty.
    this.bareSince = this.time;
    risen.seen = true;
    const crosses = (run: Run) => !run.seen && !this.clear(run, eye, [risen]);
    this.runs = this.runs.filter((run) => !crosses(run));
    this.near = this.runs;
    this.group = null;
    this.done = { down: this.scroll, up: -this.scroll };
    return true;
  }

  private dropSpares() {
    this.spares = 0;
    const kept = this.runs.filter((run) => run.seen || !run.spare);
    if (kept.length === this.runs.length) return;
    this.runs = kept;
    this.version++;
  }

  /** As a visit starts the view is already in the middle of things: composed as if it had been scrolled to. */
  private begin(eye: Eye) {
    const back = AHEAD + 60;
    this.scroll -= back;
    this.done.down = this.scroll;
    this.near = this.runs;
    if (this.splash) {
      this.splash.depth -= back;
      this.near = [...this.runs, this.splash];
    }
    while (this.done.down < this.scroll + back + AHEAD) {
      while (this.group) this.build(eye);
      this.step(1, this.done.down - this.scroll, eye);
      this.done.down += STEP;
    }
    this.move(back, eye);
    this.done.up = -this.scroll;
    // The view it opens on: these come as their pictures do, late or not.
    for (const run of this.runs) if (this.shows(run, run.depth, eye) && run.depth < SOLID) run.seen = true;
  }

  /** One more step of what lies ahead that way; false once it's far enough. */
  private ahead(scroll: 1 | -1, eye: Eye, far: number): boolean {
    const key = scroll > 0 ? "down" : "up";
    const here = scroll * this.scroll;
    if (this.done[key] < here) this.done[key] = here;
    // What's being put together comes first, whichever way it lies.
    if (this.group) {
      this.build(eye);
      return true;
    }
    const at = this.done[key] - here;
    if (at > far) return false;
    this.step(scroll, at, eye);
    this.done[key] += STEP;
    return true;
  }

  private step(scroll: 1 | -1, at: number, eye: Eye) {
    const way = { scroll } as const;
    this.gatherings(way, at, eye);
    const first = this.sample(way, at + LOST - FOCUS + STEP, eye);
    const n = first.n;
    const short = first.want - n;
    // Nothing in the middle soon, now or a little later: one that holds it. Or fewer than it should hold: one more.
    let hole = first.middle ? -1 : first.at;
    for (let n = 1; n <= HOLES && hole < 0; n++)
      if (!this.sample(way, first.at + n * STEP, eye).middle) hole = first.at + n * STEP;
    if (hole >= 0 && first.moving < this.rules.most && this.add(way, at, eye, true, hole)) return;
    // Where the owner stopped and marked the view as off (25 Dec), under a tenth of the screen was covered, or nothing
    // stood on one side of the middle. Out of the fog every image is small, so what a view needs has to set out in time.
    const { carries, covers } = this.rules;
    const later = first.at + GROWS;
    if (carries && first.moving < this.rules.most) {
      const [one, other] = this.halves(this.sample(way, later, eye), eye);
      const side = one < BARE ? -1 : other < BARE ? 1 : 0;
      const thin = one + other < covers;
      if (thin || side)
        for (const grown of thin ? GROWN : GROWN.slice(1))
          if (this.add(way, at, eye, false, -1, { at: later, side, h: grown * carries })) return;
    }
    if (short > 0.5 || (n < 3 && first.tallest < carries)) this.add(way, at, eye, false);
  }

  /** Where a scene or a family comes together a little further on, its images are placed first. */
  private gatherings(way: { scroll: 1 | -1 }, at: number, eye: Eye) {
    const soon = at + LOST + GATHERS;
    const here = this.place(this.scroll, eye.x, eye.y);
    const from = here + way.scroll * soon;
    const near: (Gathering | null)[] = [];
    let n = 0;
    if (this.kind === "site") {
      while (from >= this.stretch(n).to) n++;
      while (from < this.stretch(n).from) n--;
      for (const k of [n - 1, n, n + 1]) near.push(this.stretch(k).heart);
    } else {
      const step = from >= this.point(0).at ? 1 : -1;
      while (step > 0 ? this.point(n + 1).at <= from + STEP : this.point(n).at > from + STEP) n += step;
      for (const k of [n - 1, n, n + 1]) near.push(this.point(k));
    }
    for (const point of near) {
      if (!point) continue;
      const off = way.scroll * (point.at - from);
      if (off < 0 || off >= STEP) continue;
      this.group = {
        scroll: way.scroll,
        at: way.scroll * this.scroll + soon + off,
        point,
        members: null,
        next: 0,
        placed: 0,
        tries: 0,
        before: null,
      };
      return;
    }
  }

  /**
   * Places the next image of the scene or family being put together: one at a
   * time, so a frame never waits for all of them. Whole, or nearly, or not at
   * all: then another is tried in its place. False once it's done.
   */
  private build(eye: Eye): boolean {
    const { group } = this;
    if (!group) return false;
    const way = { scroll: group.scroll } as const;
    const at = group.at - group.scroll * this.scroll;
    if (!group.members) {
      group.members = group.point.family ? this.family(group.point, eye) : this.scene(group.point, eye);
      group.next = 0;
      group.placed = 0;
      group.before = { shownAt: new Map(this.shownAt), memory: [...this.memory], thirds: [...this.thirds], ids: this.nextId };
    }
    const { members, before } = group;
    if (at > 120 && group.next < members.length) {
      const member = members[group.next++];
      const placed = this.best(
        way,
        Math.max(0, at - LOST - GATHERS),
        eye,
        70,
        () => {
          const picture = this.pickFor(member.shape, member.among);
          return picture < 0 ? null : this.standing(way, at, eye, member, member.depth + this.between(-14, 14), picture);
        },
        true
      );
      if (placed) group.placed++;
      return true;
    }
    const of = members.length;
    if (at <= 120 || group.placed >= Math.min(of, Math.max(2, Math.ceil(of * 0.7))) || ++group.tries > 4 || !before) {
      this.group = null;
      return false;
    }
    // Not enough of it fitted: what did goes again (nobody has seen it), and it's turned round, or another is tried.
    const old = (run: Run) => run.id < before.ids || run.seen;
    this.runs = this.runs.filter(old);
    this.near = this.near.filter(old);
    this.shownAt = before.shownAt;
    this.memory = before.memory;
    this.thirds = before.thirds;
    if (this.kind !== "site") group.point.pick = Math.floor(this.random() * this.arrangements(group.point.family));
    group.point.flipX = -group.point.flipX;
    if (group.tries % 2) group.point.flipY = -group.point.flipY;
    group.members = null;
    return true;
  }

  /** An image that stands at this place on the screen, this deep, once the view has gone this far. */
  private standing(
    way: { scroll: 1 | -1 },
    at: number,
    eye: Eye,
    spot: { x: number; y: number; h: number },
    depth: number,
    picture: number,
    inSight = false
  ): Run | null {
    const { rules } = this;
    const { aspect } = this.shapes[picture];
    const height = spot.h * 2 * depth * eye.halfY;
    const width = height * aspect;
    if (width > rules.widest * 2 * depth * eye.halfX) return null;
    const size: Size = spot.h > rules.large * 0.9 ? "large" : spot.h > rules.anchor ? "medium" : "small";
    const run: Run = {
      id: 0,
      key: "",
      x: 0,
      y: 0,
      depth,
      height,
      width,
      picture,
      gone: 0,
      whole: 0,
      seen: false,
      size,
      clear: 1,
      here: false,
      out: false,
      on: false,
      inside: false,
      middle: false,
      spare: false,
    };
    const top = Math.max(rules.sizes[size].top, Math.min(rules.sizes.large.top, spot.h * 1.3));
    const nearest = Math.max(height / (2 * eye.halfY * top), width / (2 * eye.halfX * Math.min(1, rules.widest * 1.15)));
    const over = size === "large" ? 0.08 : 0.16;
    run.gone = nearest * (1 - over);
    run.whole = nearest * (1 + over);
    if (depth < run.whole) return null;
    run.x = eye.x + spot.x * depth * eye.halfX;
    run.y = eye.y + spot.y * depth * eye.halfY;
    run.depth = depth - (this.away(run, eye) ? 1 : -1) * way.scroll * at;
    // It can't be put where it would be in sight already.
    return !inSight && this.shows(run, run.depth, eye) ? null : run;
  }

  private pickFor(shape: Spot["shape"], among?: number[]) {
    for (let i = 0; i < 40; i++) {
      const picture = among ? among[Math.floor(this.random() * among.length)] : this.draw();
      if (picture < 0) continue;
      const { aspect } = this.shapes[picture];
      if ((shape === "tall" && aspect > 0.95) || (shape === "wide" && aspect < 1.15) || this.used(picture)) continue;
      return picture;
    }
    return -1;
  }

  /**
   * How deep each of a group's images stands. On each side of the middle the
   * outermost is the nearest: what's deeper moves out more slowly as it comes
   * closer, so the group opens up instead of running into itself. A little apart
   * in depth, they arrive one after another.
   */
  private depths(spots: { x: number; y: number }[], eye: Eye, from: number, to: number) {
    const tall = eye.halfY > eye.halfX;
    const depths = new Map<number, number>();
    for (const side of [1, -1]) {
      let depth = this.between(from, to);
      spots
        .map((spot, i) => ({
          i,
          side: (tall ? spot.y : spot.x) >= 0 ? 1 : -1,
          out: Math.hypot(spot.x * eye.halfX, spot.y * eye.halfY),
        }))
        .filter((spot) => spot.side === side)
        .sort((a, b) => b.out - a.out)
        .forEach(({ i }) => {
          depths.set(i, depth);
          depth += this.between(this.turns.within[0], this.turns.within[1]);
        });
    }
    return depths;
  }

  private scene(point: Gathering, eye: Eye): Member[] {
    const spots = this.scenes()
      [point.pick].map((spot) => ({
        ...spot,
        x: spot.x * point.flipX + this.between(-0.04, 0.04),
        y: spot.y * point.flipY + this.between(-0.04, 0.04),
      }))
      .sort((a, b) => b.h - a.h);
    const depths = this.depths(spots, eye, 175, 225);
    return spots.map((spot, i) => ({ ...spot, depth: depths.get(i) ?? 200 }));
  }

  private family(point: Gathering, eye: Eye): Member[] {
    const spots = FAMILIES[point.pick];
    // A project with enough pictures not seen lately.
    let among: number[] = [];
    for (let i = 0; i < 12 && among.length < spots.length + 2; i++) {
      const project = this.shapes[Math.floor(this.random() * this.shapes.length)].project;
      among = this.shapes.flatMap((shape, k) =>
        shape.project === project && !this.used(k) && (i > 7 || this.hasCome(k)) ? [k] : []
      );
    }
    const tall = eye.halfY > eye.halfX;
    const h = tall ? this.between(0.2, 0.26) : this.between(0.28, 0.4);
    // On one side of the middle, so it all goes the same way.
    const middle = {
      x: point.flipX * (tall ? this.between(0, 0.2) : this.between(0.4, 0.54)),
      y: point.flipY * (tall ? this.between(0.4, 0.5) : this.between(0, 0.2)),
    };
    const ratio = eye.halfY / eye.halfX;
    const places = spots.map((spot) => ({
      x: middle.x + point.flipX * spot.x * h * 2 * ratio,
      y: middle.y + point.flipY * spot.y * h * 2,
      h: spot.h * h,
    }));
    const depths = this.depths(places, eye, 180, 215);
    return places.map((place, i) => ({
      ...place,
      depth: depths.get(i) ?? 200,
      shape: i && spots.length !== 2 ? undefined : ("tall" as const),
      among,
    }));
  }

  /** Something to come upon to that side. */
  private beside(way: { x: number; y: number }, eye: Eye): boolean {
    for (let at = 14; at <= BESIDE; at += BESIDE_STEP) {
      const view = this.sample(way, at + 10, eye);
      if (!view.middle && at > 30 && view.moving < this.rules.most && this.add(way, at + 10, eye, true, at + 10)) return true;
      if (view.want - view.n > 0.5 && view.moving < this.rules.most && this.add(way, at, eye, false)) return true;
    }
    return false;
  }

  /** When, along a scroll, an image has clearly arrived. */
  private arrives(run: Run, scroll: 1 | -1, eye: Eye) {
    const away = this.away(run, eye) === scroll > 0;
    return away ? this.enters(run, eye) - run.depth : run.depth - ARRIVED;
  }

  /** The depth at which one that goes away comes into view: from the camera, or over the screen's edge. */
  private enters(run: Run, eye: Eye) {
    return Math.max(
      this.nearest(run),
      (Math.abs(run.x - eye.x) - run.width / 2) / eye.halfX,
      (Math.abs(run.y - eye.y) - run.height / 2) / eye.halfY
    );
  }

  /** Tries many images that would come into sight there, and places the best: at `hole` it has to hold the middle, and by `grown.at` to have grown to that size, on that side. */
  private add(
    way: Way,
    at: number,
    eye: Eye,
    middle: boolean,
    hole = -1,
    grown?: { at: number; side: number; h: number },
    least = 0
  ): boolean {
    const scrolls = "scroll" in way;
    const from = scrolls || !middle ? at : Math.max(0, at - 120);
    return this.best(
      way,
      from,
      eye,
      hole < 0 && !grown ? TRIES : 2 * TRIES,
      (noLarge) => {
        const run = this.invent(way, at, eye, noLarge, middle);
        if (run && grown) {
          const { depth, x, y } = this.along(run, way, grown.at, eye);
          const box = this.box(run, depth, x, y, eye);
          const place = eye.halfY > eye.halfX ? -box.y : box.x;
          if (depth < this.nearest(run) || depth > FOCUS || box.h < grown.h) return null;
          if (Math.abs(box.x) > 0.95 || Math.abs(box.y) > 0.95 || place * grown.side < (grown.side ? 0.12 : 0)) return null;
          return run;
        }
        if (!run || hole < 0) return run;
        // It has to hold the middle just where nothing does.
        const { depth, x, y } = this.along(run, way, hole, eye);
        const box = this.box(run, depth, x, y, eye);
        return depth > this.nearest(run) && depth < FOCUS && inMiddle(box) && box.h >= least * this.rules.anchor ? run : null;
      },
      false,
      0,
      hole < 0 ? this.turns.apart : this.turns.apart * 0.6
    );
  }

  /** Tries this many of what `make` comes up with, and places the best; `apart` is how far from others it has to arrive. */
  private best(
    way: Way,
    from: number,
    eye: Eye,
    tries: number,
    make: (noLarge: boolean) => Run | null,
    group = false,
    stay = 0,
    apart: number = this.turns.apart,
    trail: Run[] = []
  ): boolean {
    const scrolls = "scroll" in way;
    // Beside the view it's a spare: it only has to do along the pan, and goes if the gallery scrolls instead.
    const spare = !scrolls;
    const samples: Sample[] = [];
    const until = stay || (scrolls ? (group ? LOST + 251 : LOST + 11) : 220);
    for (let u = from; u < from + until; u += LOOK) samples.push(this.sample(way, u, eye, !scrolls || from < 0));
    const arrivals: number[] = [];
    const exits: number[] = [];
    if (scrolls)
      for (const run of this.near) {
        // Off to the side all the way through the fog: it never comes in.
        if (run === this.splash) continue;
        if (this.enters(run, eye) > ARRIVED || this.aside(run)) continue;
        arrivals.push(this.arrives(run, way.scroll, eye));
        exits.push(-this.arrives(run, way.scroll > 0 ? -1 : 1, eye));
      }

    const early = samples.slice(0, 12);
    const noLarge = !early.some((s) => s.large);
    const good: { run: Run; cost: number }[] = [];
    let least = Number.POSITIVE_INFINITY;
    for (let i = 0; i < tries; i++) {
      const run = make(noLarge);
      if (!run) continue;
      run.emerges = false;
      if (scrolls && !stay && this.inSightOf && from < 0 && run.depth > run.gone && this.shows(run, run.depth, this.inSightOf)) {
        if (run.depth < EMERGES) continue;
        run.emerges = true;
      }
      if (scrolls && !stay) {
        const arrives = this.arrives(run, way.scroll, eye);
        if (arrivals.some((a) => Math.abs(a - arrives) < apart)) continue;
        // Leaving together would be arriving together on the way back.
        const leaves = -this.arrives(run, way.scroll > 0 ? -1 : 1, eye);
        if (exits.some((a) => Math.abs(a - leaves) < (group ? this.turns.apart / 2 : apart))) continue;
      }
      if (this.inSplashWay(run, eye) || (this.way && scrolls && !stay && this.together(run, eye))) continue;
      let cost = this.judge(run, way, samples, eye, scrolls);
      // Seen on the pan it stays: better if it doesn't come back in together with another as the gallery scrolls on.
      if (spare && cost < least) cost += 1.5 * this.crowds(run, eye);
      // Better where it isn't in the way of those left behind, as the gallery scrolls back.
      if (trail.length && cost < least && !this.clear(run, eye, trail)) cost += 6;
      if (cost >= least || cost === Number.POSITIVE_INFINITY) continue;
      good.push({ run, cost });
      if (good.length < KEEPS) continue;
      good.sort((a, b) => a.cost - b.cost);
      good.length = KEEPS;
      least = good[KEEPS - 1].cost;
    }
    good.sort((a, b) => a.cost - b.cost);
    const best = good.find(({ run }) => spare || stay || this.clear(run, eye))?.run;
    if (!best) return false;
    best.id = this.nextId++;
    best.key = `run-${best.id}`;
    best.spare = spare;
    if (spare) this.spares++;
    this.runs.push(best);
    if (this.near !== this.runs) this.near.push(best);
    if (this.runs.length > MOST_RUNS) this.forget(eye);
    this.pictures.add(best.picture);
    this.shownAt.set(best.picture, ++this.shownCount);
    this.remember(best, eye);
    this.version++;
    return true;
  }

  /** How many times, either way through the scroll, it would arrive together with another. */
  private crowds(run: Run, eye: Eye) {
    if (this.enters(run, eye) > ARRIVED) return 0;
    let n = 0;
    for (const scroll of [1, -1] as const) {
      const at = this.arrives(run, scroll, eye);
      if (at < 0) continue;
      for (const other of this.near)
        if (
          other !== this.splash &&
          Math.abs(this.arrives(other, scroll, eye) - at) < this.turns.apart &&
          this.enters(other, eye) <= ARRIVED
        )
          n++;
    }
    return n;
  }

  /** A closer look, at short steps: it covers no other from its arrival to its leaving, as the gallery scrolls. */
  private clear(run: Run, eye: Eye, others = this.near) {
    const away = this.away(run, eye);
    for (const other of others) {
      if (other === this.splash || (this.aside(other) && !run.spare)) continue;
      const same = this.away(other, eye) === away;
      // Going the same way they keep their distance in depth; else they pass each other.
      const from = this.nearest(run) * 0.92;
      const till = this.way?.apart || LOST + 12;
      for (let depth = from; depth < till; depth += 7) {
        const deep = same ? other.depth + depth - run.depth : other.depth + run.depth - depth;
        if (deep < this.nearest(other) * 0.92 || deep > till) continue;
        if (Math.abs((run.x - eye.x) / depth - (other.x - eye.x) / deep) > run.width / 2 / depth + other.width / 2 / deep)
          continue;
        if (Math.abs((run.y - eye.y) / depth - (other.y - eye.y) / deep) > run.height / 2 / depth + other.height / 2 / deep)
          continue;
        if (
          this.hidden(this.box(run, depth, eye.x, eye.y, eye), depth, this.box(other, deep, eye.x, eye.y, eye), deep) <=
          this.rules.hides
        )
          continue;
        const u = (run.x - eye.x) / depth / eye.halfX;
        const v = (run.y - eye.y) / depth / eye.halfY;
        if (Math.abs(u) - run.width / 2 / depth / eye.halfX < 1 && Math.abs(v) - run.height / 2 / depth / eye.halfY < 1)
          return false;
      }
    }
    return true;
  }

  /** One image that would come into sight at that point, at random. */
  private invent(way: Way, at: number, eye: Eye, noLarge: boolean, middle: boolean): Run | null {
    const { rules } = this;
    const roll = this.random();
    const size: Size = roll < (noLarge ? 0.5 : 0.08) ? "large" : roll < (noLarge ? 0.72 : 0.5) ? "medium" : "small";
    const kind = rules.sizes[size];
    const picture = this.draw();
    if (picture < 0) return null;
    const { aspect } = this.shapes[picture];
    const height = this.between(kind.from, kind.to) * 600 * eye.halfY;
    const width = height * aspect;
    const run: Run = {
      id: 0,
      key: "",
      x: 0,
      y: 0,
      depth: 0,
      height,
      width,
      picture,
      gone: 0,
      whole: 0,
      seen: false,
      size,
      clear: 1,
      here: false,
      out: false,
      on: false,
      inside: false,
      middle: false,
      spare: false,
    };
    const limit = (top: number) => {
      // At rest it's there or it isn't, halfway between the two (scene.tsx, nearStrength).
      const nearest = Math.max(height / (2 * eye.halfY * top), width / (2 * eye.halfX * rules.widest));
      const over = size === "large" ? 0.08 : 0.16;
      run.gone = nearest * (1 - over);
      run.whole = nearest * (1 + over);
    };
    limit(kind.top);

    if ("scroll" in way) {
      // Somewhere along its stay it stands at this place on the screen.
      const deep = this.between(this.nearest(run) * 1.05, LOST + 11);
      const reach = middle ? 0.45 : 1.05;
      // One in four stands by an edge there.
      const out =
        !middle && this.random() < 0.25 ? (this.random() < 0.5 ? -1 : 1) * this.between(OUTER, 1) : this.between(-reach, reach);
      run.x = eye.x + out * deep * eye.halfX;
      run.y = eye.y + this.between(-reach, reach) * deep * eye.halfY;
      const away = this.away(run, eye) === way.scroll > 0;
      if (away) {
        // It comes in over the screen's edge, or, smaller, from the camera.
        if (this.enters(run, eye) <= this.nearest(run)) limit(kind.enter);
        const enters = this.enters(run, eye);
        if (enters > ARRIVED - 60) return null;
        run.depth = enters - at;
      } else {
        const b = this.box(run, LOST, eye.x, eye.y, eye);
        if (Math.abs(b.x) - b.w > 0.96 || Math.abs(b.y) - b.h > 0.96) return null;
        run.depth = LOST + at;
      }
      return run;
    }

    if (middle) {
      // Beyond the edge now, in the middle once the view has gone this far.
      run.depth = this.between(run.whole, Math.min(FOCUS + 5, (1.6 * at) / Math.hypot(way.x * eye.halfX, way.y * eye.halfY)));
      if (run.depth < run.whole) return null;
      run.x = eye.x + way.x * at + this.between(-0.3, 0.3) * run.depth * eye.halfX;
      run.y = eye.y + way.y * at + this.between(-0.3, 0.3) * run.depth * eye.halfY;
      return this.shows(run, run.depth, eye) ? null : run;
    }
    run.depth = this.between(this.nearest(run) * 1.1, FOCUS + 5);
    if (run.depth < run.whole) return null;
    const across = Math.abs(way.x) > this.random();
    if (across) {
      run.x = eye.x + way.x * at + Math.sign(way.x) * (run.depth * eye.halfX + width / 2);
      run.y = eye.y + way.y * at + this.between(-0.9, 0.9) * run.depth * eye.halfY;
    } else {
      run.x = eye.x + way.x * at + this.between(-0.9, 0.9) * run.depth * eye.halfX;
      run.y = eye.y + way.y * at + Math.sign(way.y || 1) * (run.depth * eye.halfY + height / 2);
    }
    // Not in sight now.
    if (this.shows(run, run.depth, eye)) return null;
    return run;
  }

  /** How badly an image would sit with what's there during its stay; Infinity if it can't. */
  private judge(run: Run, way: Way, samples: Sample[], eye: Eye, arriving: boolean): number {
    const { rules } = this;
    let cost = 0;
    let stays = 0;
    let bigFor = 0;
    let third = 0;
    let behind = 0;
    let crowd = 0;
    const tall = eye.halfY > eye.halfX;
    for (const sample of samples) {
      const { depth, x, y } = this.along(run, way, sample.at, eye);
      const nearest = this.nearest(run);
      if (depth < nearest * 0.92 || depth > LOST + 12) {
        if (stays && arriving) break;
        continue;
      }
      const box = this.box(run, depth, x, y, eye);
      if (Math.abs(box.x) - box.w > 1 || Math.abs(box.y) - box.h > 1) {
        if (stays && arriving) break;
        continue;
      }
      // None covers another, with some air between; the cursor's lean moves them against each other a little (PARALLAX_AMOUNT).
      let near = 0;
      let alike = 0;
      for (const other of sample.boxes) {
        const o = other.box;
        if (other.run === this.splash) continue;
        const lean = 3 * Math.abs(1 / depth - other.close);
        const airX = (rules.air * 2 * eye.halfY + lean) / eye.halfX;
        const airY = rules.air * 2 + lean / eye.halfY;
        const gapX = Math.abs(box.x - o.x) - box.w - o.w;
        const gapY = Math.abs(box.y - o.y) - box.h - o.h;
        const ratio = (box.w * box.h) / (o.w * o.h);
        if (
          rules.carries &&
          ((ratio < ALIKE && ratio > 1 / ALIKE) ||
            Math.max(box.h, o.h) < TINY * rules.anchor ||
            Math.min(box.h, o.h) > rules.carries) &&
          Math.max(gapX * eye.halfX, gapY * eye.halfY) < NEXT_TO * eye.halfY
        )
          alike++;
        if (gapX < airX && gapY < airY) {
          // One well behind another is fine (the owner, 25 Dec), not two at about one depth: they'd move as one.
          const hidden = this.hidden(box, depth, o, 1 / other.close);
          if (hidden > rules.hides) return Number.POSITIVE_INFINITY;
          if (hidden > 0 && ++behind > PASSES) return Number.POSITIVE_INFINITY;
          near += BEHIND_COSTS * hidden;
          continue;
        }
        const gap = Math.max(gapX * eye.halfX, gapY * eye.halfY) / eye.halfY;
        if (gap < 0.2) near += (0.2 - gap) * 2;
      }
      if (depth < nearest || depth > LOST) continue;
      // The last place is kept for one that holds the middle, while nothing does.
      if (sample.moving + 1 > rules.most - (sample.middle || inMiddle(box) ? 0 : 1)) return Number.POSITIVE_INFINITY;
      if (depth > FOCUS) continue;
      const n = sample.n + 1;
      stays++;
      const beyond = n - sample.want;
      cost += beyond > 0.6 ? ((beyond - 0.2) ** 2 * 7) / sample.want : -0.25;
      cost += near;
      // Three of about one size side by side, large or small, looked the same everywhere (the owner, 25 Dec).
      if (alike) {
        // Once dragged, one beside another that has a third beside it counts too: a row of three.
        if (alike === 1 && this.landed && this.bunches(sample, box, eye, IN_A_ROW)) alike = 2;
        cost += alike > 1 ? 6 : 0.8;
        if (alike > 1 && ++crowd > CROWDS) return Number.POSITIVE_INFINITY;
      }
      if (inMiddle(box)) cost -= sample.middle ? 0 : 2.6;
      const big = Math.max(sample.tallest, box.h);
      if (box.h > rules.large) {
        bigFor++;
        const place = tall ? -box.y : box.x;
        third += place;
        cost += sample.large ? 1.2 : -2;
      }
      // One of them at least is solid, and not all of them tiny.
      if (!sample.solid) cost += depth < SOLID ? -1.1 : 0.5;
      if (big < rules.anchor) cost += 0.6;
      if (rules.carries && sample.n < 3 && sample.tallest < rules.carries)
        cost -= box.h >= rules.carries ? 2 : sample.n === 2 ? 0.8 : 0;
      if (!sample.outer && Math.abs(box.x) > OUTER) cost -= rules.outward;
      // Spread over the screen, not all in one third of it.
      const here = thirdOf(tall ? -box.y : box.x);
      cost += 0.3 * (3 * sample.thirds[here] - sample.n) * (sample.n > 1 ? 1 : 0.5);
      // Something big and something small together.
      const small = Math.min(sample.smallest, box.h);
      if (big >= 2.1 * small) cost -= 0.9;
    }
    if (arriving && stays < Math.min(4, samples.length)) return Number.POSITIVE_INFINITY;
    if (!stays) return 0;
    // One that never reaches the screen's edge dissolves where it stands, or comes up there: the larger, the odder.
    const upThere = this.enters(run, eye) <= this.nearest(run) * 1.02;
    // Never first seen large (come.ts, b): a large one comes from the distance, or slides in over the edge.
    if (upThere && this.way?.first && run.size === "large" && "scroll" in way && this.away(run, eye) === way.scroll > 0)
      return Number.POSITIVE_INFINITY;
    if (upThere) cost += run.size === "large" ? 2.5 : run.size === "medium" ? 1 : 0;
    if (bigFor) {
      // Large ones take turns left, centre and right (top, middle and bottom on a phone).
      const at = third / bigFor;
      const turn = thirdOf(at);
      const usual = (this.thirds[0] + this.thirds[1] + this.thirds[2]) / 3;
      cost += clamp(this.thirds[turn] - usual, -3, 3) * 1.5;
    }
    // Not where one like it was a while ago.
    const it = this.sketch(run, eye);
    for (let i = 0; i < this.memory.length; i++) {
      const m = this.memory[i];
      const apart = Math.hypot(it.x - m.x, it.y - m.y) + Math.abs(Math.log(it.h / m.h)) * 0.5 + (it.side === m.side ? 0 : 0.35);
      if (apart < 0.6) cost += (0.6 - apart) * 4;
    }
    const project = this.shapes[run.picture].project;
    for (const { run: other } of samples[0].boxes) if (project && this.shapes[other.picture]?.project === project) cost += 0.8;
    return cost + this.random() * 0.8;
  }

  /** How much of the farther of two images the nearer one hides, from 0 to 1; more than any allowed if they're too close in depth for that. */
  private hidden(a: Box, deepA: number, b: Box, deepB: number) {
    const { behind } = this.rules;
    if (!behind || Math.max(deepA, deepB) < behind * Math.min(deepA, deepB)) return Number.POSITIVE_INFINITY;
    const far = deepA > deepB ? a : b;
    // Seen behind, it's the smaller one: a small one before a large one looked stuck on it.
    if (far.h > (deepA > deepB ? b : a).h) return Number.POSITIVE_INFINITY;
    const x = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x - a.w, b.x - b.w);
    const y = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y - a.h, b.y - b.h);
    return x <= 0 || y <= 0 ? 0 : (x * y) / (4 * far.w * far.h);
  }

  /** An image's path across the screen in a few numbers. */
  private sketch(run: Run, eye: Eye) {
    return {
      x: (run.x - eye.x) / (280 * eye.halfX),
      y: (run.y - eye.y) / (280 * eye.halfY),
      h: run.height / eye.halfY,
      side: this.away(run, eye) ? 1 : -1,
      size: run.size,
    };
  }

  private remember(run: Run, eye: Eye) {
    const it = this.sketch(run, eye);
    this.memory.push(it);
    if (this.memory.length > REMEMBERS) this.memory.shift();
    if (run.size !== "large") return;
    // Where it is while it's large.
    const deep = clamp(run.height / (2 * eye.halfY * this.rules.large), this.nearest(run), LOST + 11);
    const depth = (deep + this.nearest(run)) / 2;
    const place = eye.halfY > eye.halfX ? -(run.y - eye.y) / (depth * eye.halfY) : (run.x - eye.x) / (depth * eye.halfX);
    this.thirds[thirdOf(place)]++;
  }

  /**
   * The view was panned. What was composed for scrolling from the old place, and
   * nobody has seen, goes: it's composed anew from here. What stands beside the
   * view stays, to be come upon.
   */
  /**
   * Dragged: the place it will land on is composed whole, as a visit's opening is, at every depth and with what comes
   * next as the gallery scrolls on (25 Dec; the owner: "I really like the initial scroll but as soon as I panned it,
   * things started to look off"). Until then images were picked one at a time for the drag alone: once it scrolled on,
   * they shrank into the distance side by side, or flew past with nothing behind them. What can be seen now stays; new
   * ones wait beyond the window's edge or, far off (EMERGES), come up out of the distance as they do on a scroll.
   */
  private lands(eye: Eye, there: Eye, pans: boolean, over: () => boolean) {
    const from = this.from as { x: number; y: number };
    if (Math.hypot(there.x - from.x, there.y - from.y) > LANDS_ELSEWHERE) {
      this.from = { x: there.x, y: there.y };
      this.group = null;
      this.spares = 0;
      // What nobody has seen was composed for elsewhere.
      const awake: Run[] = [];
      for (const run of this.runs) {
        if (!run.seen) continue;
        if (pans && !run.here && this.leaves(run, eye, there) && !this.shows(run, run.depth, eye)) this.asleep.push(run);
        else awake.push(run);
      }
      this.runs = awake;
      if (this.asleep.length > MOST_RUNS) this.asleep.splice(0, this.asleep.length - MOST_RUNS);
      this.version++;
      // The landing itself is furnished; from there on it's composed for the scroll.
      this.done = { down: this.scroll, up: -this.scroll };
      this.landed = true;
    }
    this.inSightOf = eye;
    if (!pans) return;
    this.wakes(eye, there);
    // What's put there for the drag may show (show, aside): the scroll it was put there at is this one.
    this.restedAt = this.scroll;
    this.gather(there);
    // What the landing itself lacks comes first: a short flick lands before the rest is composed.
    while (this.furnish(there)) if (over()) break;
    while (this.ahead(this.heading, there, 2 * STEP)) if (over()) break;
    this.gather(eye);
    // Nor is the middle left empty on the way.
    const x = there.x - eye.x;
    const y = there.y - eye.y;
    const long = Math.hypot(x, y);
    if (long > 1 && !over() && this.bringing(there) < this.atOnce) this.keepsMiddle({ x: x / long, y: y / long }, eye);
    this.bareSince = null;
  }

  /** Whether a drag, from here to where it lands, keeps clear of where the view was as this one was last seen. */
  private leaves(run: Run, eye: Eye, there: Eye) {
    if (!run.from) return false;
    const x = there.x - eye.x;
    const y = there.y - eye.y;
    const along = clamp(((run.from.x - eye.x) * x + (run.from.y - eye.y) * y) / Math.max(x * x + y * y, 0.001), 0, 1);
    return Math.hypot(eye.x + along * x - run.from.x, eye.y + along * y - run.from.y) > LANDS_ELSEWHERE;
  }

  /** Dragged back past where they were seen, they're there again: from beyond the window's edge, or out of the distance. */
  private wakes(eye: Eye, there: Eye) {
    if (!this.asleep.length) return;
    const still = this.asleep.filter((run) => {
      if (this.leaves(run, eye, there)) return true;
      // Scrolled meanwhile it can stand in the middle of the window by now, near: there it would pop up.
      const box = this.box(run, run.depth, eye.x, eye.y, eye);
      if (run.depth > run.gone && run.depth < EMERGES && Math.abs(box.x) + box.w < 1 && Math.abs(box.y) + box.h < 1) return true;
      // Its picture has been given to another meanwhile: that one goes, if nobody has seen it yet.
      const other = this.runs.find((o) => o.picture === run.picture && Math.abs(o.depth) < 2 * LOST);
      if (other?.seen) return true;
      if (other) this.runs.splice(this.runs.indexOf(other), 1);
      this.runs.push(run);
      return false;
    });
    if (still.length === this.asleep.length) return;
    this.asleep = still;
    this.version++;
  }

  /**
   * The view a drag lands on covers as much as one that's scrolled to, on both sides of the middle (25 Dec; the
   * owner: "I definitely noticed these thin moments"). Composed only by what comes into sight along the scroll, it held
   * three or four, most of them far off and small: nothing looked at the landing itself. One that stands there as the
   * drag ends, large enough for what's lacking, waits beyond the window's edge.
   */
  private furnish(there: Eye): boolean {
    const way = { scroll: this.heading } as const;
    // What was put there for the drag counts: it's there as the drag ends.
    const view = this.sample(way, 0, there, true);
    if (view.moving >= this.rules.most || this.bringing(there) >= this.atOnce) return false;
    const [one, other] = this.halves(view, there);
    const lacks = (this.way?.lands ?? LANDS_ON) - one - other;
    const empty = one < BARE || other < BARE;
    if (lacks <= 0 && !empty && view.middle) return false;
    const side = one < other ? -1 : 1;
    const tall = there.halfY > there.halfX;
    const { large, medium } = this.rules.sizes;
    // Nor does it as the gallery scrolls on from there.
    const onward = [70, 140].map((at) => this.sample(way, at, there, true));
    return this.best(
      way,
      -1,
      there,
      TRIES,
      () => {
        for (let i = 0; i < 6; i++) {
          const picture = this.draw();
          if (picture < 0) return null;
          const { aspect } = this.shapes[picture];
          // As tall as it has to be to cover what's lacking, or nearly: one of the gallery's own sizes, as near as that takes.
          const fills = Math.sqrt((clamp(lacks, 0.03, 0.09) * there.halfX) / there.halfY / aspect);
          const h = clamp(fills * this.between(0.75, 1.25), 0.16, 0.52);
          const { from, to } = h > 0.3 || this.random() < 0.6 ? large : medium;
          const depth = (300 * this.between(from, to)) / h;
          if (depth > SOLID) continue;
          const out = (empty || this.random() < 0.7 ? side : -side) * this.between(0.1, view.middle ? 0.8 : 0.45);
          const off = this.between(-0.75, 0.75) * (view.middle ? 1 : 0.6);
          const run = this.standing(way, 0, there, { x: tall ? off : out, y: tall ? -out : off, h }, depth, picture, true);
          if (!run) continue;
          // It stands there still a little further on.
          const { depth: later } = this.along(run, way, ENDURES, there);
          if (later < this.nearest(run) || later > FOCUS) continue;
          if (this.inSightOf && run.depth < EMERGES && this.shows(run, run.depth, this.inSightOf)) continue;
          const box = this.box(run, run.depth, there.x, there.y, there);
          if ((!view.middle && !inMiddle(box)) || this.bunches(view, box, there)) continue;
          const crowds = onward.some((v) => {
            const { depth: deep } = this.along(run, way, v.at, there);
            return (
              deep > this.nearest(run) && deep < FOCUS && this.bunches(v, this.box(run, deep, there.x, there.y, there), there)
            );
          });
          if (!crowds) return run;
        }
        return null;
      },
      true,
      0,
      this.turns.apart / 2
    );
  }

  /** How many a drag brings into sight about now: just arrived, or on their way in from here to where it lands. */
  private bringing(there: Eye) {
    const eye = this.inSightOf ?? there;
    const came = this.arrived.filter((at) => this.time - at < this.turns.ms).length;
    const coming = (run: Run) => !run.here && !run.out && run.depth < FOCUS && this.shows(run, run.depth, there);
    return came + this.near.filter((run) => coming(run) && (run.emerges || !this.shows(run, run.depth, eye))).length;
  }

  /** Whether it would make three alike side by side in this view, one next to the other (the owner, 25 Dec). */
  private bunches(view: Sample, box: Box, eye: Eye, nextTo = NEXT_TO) {
    const { anchor, carries } = this.rules;
    const all = [box, ...view.boxes.flatMap((b) => (b.close * FOCUS < 1 ? [] : [b.box]))];
    const next = (a: Box, b: Box) =>
      Math.max((Math.abs(a.x - b.x) - a.w - b.w) * eye.halfX, (Math.abs(a.y - b.y) - a.h - b.h) * eye.halfY) < nextTo * eye.halfY;
    const alike = (a: Box, b: Box) => {
      const ratio = (a.w * a.h) / (b.w * b.h);
      return (ratio < ALIKE && ratio > 1 / ALIKE) || Math.max(a.h, b.h) < TINY * anchor || Math.min(a.h, b.h) > carries;
    };
    const group = [box];
    for (const a of group) for (const b of all) if (!group.includes(b) && alike(a, b) && next(a, b)) group.push(b);
    return group.length > 2;
  }

  private keepsMiddle(way: { x: number; y: number }, eye: Eye) {
    for (let at = 14 + BESIDE_STEP; at <= BESIDE; at += BESIDE_STEP) {
      const view = this.sample(way, at + 10, eye);
      // A large one: smaller ones shrank to a row of tiny ones as it was scrolled on.
      if (!view.middle && view.moving < this.rules.most && this.add(way, at + 10, eye, true, at + 10, undefined, HOLDS)) return;
    }
  }

  private panned(eye: Eye) {
    this.group = null;
    const kept: Run[] = [];
    const lined: Run[] = [];
    for (const run of this.runs) {
      if (!run.seen && !run.spare && run.depth > run.whole && run.depth < SOLID && !this.shows(run, run.depth, eye)) {
        run.spare = true;
        this.spares++;
      }
      (run.seen || run.spare ? kept : lined).push(run);
    }
    // Those lined up to arrive next stay where they still fit: without them the view ran thin after a pan.
    const { near } = this;
    this.near = kept.filter((run) => run.depth > -LOST && run.depth < 2 * LOST);
    for (const run of lined) {
      if (Math.abs(run.depth) > LOST + AHEAD || this.enters(run, eye) > ARRIVED || this.crowds(run, eye) || !this.clear(run, eye))
        continue;
      this.near.push(run);
      kept.push(run);
    }
    this.near = near;
    if (kept.length === this.runs.length) return;
    this.runs = kept;
    this.version++;
  }

  /** Too many to keep: the farthest off go. */
  private forget(eye: Eye) {
    const off = (r: Run) => Math.abs(r.depth) + 2 * Math.hypot(r.x - eye.x, r.y - eye.y);
    this.runs.sort((a, b) => off(a) - off(b));
    this.runs.length = Math.floor(MOST_RUNS * 0.8);
  }

  /** The images to have ready: in view, or soon to be, whichever way the view goes. */
  mounted(eye: Eye, margin = 240): Run[] {
    return this.runs.filter(
      (run) =>
        run.depth > run.gone - margin &&
        run.depth < LOST + margin &&
        Math.abs(run.x - eye.x) - run.width / 2 < LOST * eye.halfX + 70 &&
        Math.abs(run.y - eye.y) - run.height / 2 < LOST * eye.halfY + 70
    );
  }
}

/** Left, centre or right third of the screen (top, middle or bottom). */
const thirdOf = (place: number) => (place < -1 / 3 ? 0 : place < 1 / 3 ? 1 : 2);

/** Whether a part of it lies in the middle ninth of the screen, by a little more than a hair. */
function inMiddle(box: Box) {
  return Math.abs(box.x) - box.w < 0.31 && Math.abs(box.y) - box.h < 0.31;
}
