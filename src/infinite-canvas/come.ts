/**
 * How images come into sight: each opens from a dot in the distance to its true
 * size, with no fading. The owner's pick of three (26 Dec; the other two, which
 * fade, are on the branch arrivals-a-and-b), halfway between how full it was
 * then and as full as without it: "somewhere in between should feel the best".
 *
 * Before (25 Dec): "that image just popped up out of nowhere", "this big thing
 * should show up farther away", "too soon to appear and then it disappeared too
 * quickly". Every image went from unseen to clearly there in a tenth of a
 * second, by the clock, however deep or large it was. Now it follows the depth
 * it travels (composer.ts, coming).
 */
export type Way = {
  /** First seen this deep, and all there from this deep. */
  far: number;
  full: number;
  /** Going away it stays as it is until here, and is gone there: past where others come in, or it blinked as the scroll turned. */
  leaves: number;
  gone: number;
  /** What the composer goes by (seeTo): in view from here, solid, arrived, as good as gone. */
  focus: number;
  solid: number;
  arrived: number;
  lost: number;
  /** One let in late is all there after this much depth… */
  over: number;
  /** …or after this much if it's near by then… */
  overNear: number;
  /** …and at least as fast as it would at rest, over this long (0: only with its depth): late, near and large, it stood there pale. */
  steady: number;
  /** At rest it's all there after this long. */
  rests: number;
  /** …and one coming from the camera after this much. */
  nearby: number;
  /** One that's taller than this share of the screen takes at least this long to be all there (0: as any other). */
  large: number;
  calmly: number;
  /** Where two rest one over the other they drift apart (composer.ts, parts). */
  parts: boolean;
  /** …over this long. */
  drifts: number;
  /** Next to each other on the way in, two are at least this far apart in depth: at one depth they appeared "all at once" (laptop and phone)… */
  between: [number, number];
  /** …and so are the images of one scene or family, from this to this. */
  within: [[number, number], [number, number]];
  /** So many more may be in sight: the farthest are hardly there yet. */
  more: number;
  /** A view covers at least this share of the screen (Rules.covers, laptop and phone), if not the usual one. */
  covers?: [number, number];
  /** Where a drag lands it covers this (LANDS_ON), and two may come into sight in this many milliseconds (TURNS; laptop and phone). */
  lands: number;
  turn: [number, number];
  /** With two half open in the last so many milliseconds, a third opens more slowly (laptop and phone; 0: it doesn't): swiped
   *  sideways after a scroll, all those on their way were there at once. */
  queue: [number, number];
  /** Placed so that none covers another from this deep on (composer.ts, clear); 0: from where it's as good as gone. */
  apart: number;
};

export const OPENS: Way = {
  far: 795,
  full: 440,
  leaves: 850,
  gone: 950,
  focus: 620,
  solid: 590,
  arrived: 641,
  lost: 656,
  over: 210,
  overNear: 190,
  steady: 1000,
  rests: 850,
  nearby: 190,
  large: 0.2,
  calmly: 1050,
  parts: true,
  drifts: 700,
  between: [85, 85],
  within: [
    [74, 86],
    [74, 86],
  ],
  lands: 0.13,
  turn: [380, 500],
  queue: [0, 620],
  apart: 800,
  covers: [0.16, 0.16],
  more: 1,
};
