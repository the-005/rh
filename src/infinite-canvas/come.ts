/**
 * How images come into sight (25 Dec, evening, on trial): `?come=a`, `b` or `c`;
 * without it the gallery is as it was. The owner: "that image just popped up out
 * of nowhere", "this big thing should show up farther away", "too soon to appear
 * and then it disappeared too quickly". Every image went from unseen to clearly
 * there in a tenth of a second, by the clock, however deep or large it was. In
 * all three it now follows the depth it travels (composer.ts, coming).
 *
 * a: far, small and faint first, clearer as it comes closer.
 * b: the same from farther off, and a large one is never first seen large.
 * c: no fading: it opens from a dot in the distance to its true size. The owner's pick
 * (26 Dec), halfway between how full it was then and as full as without it.
 *
 * No page in here: composer.ts runs without one (look.ts reads the address).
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
  /** Dragged in over the edge it's all there this soon (0: as any other): it takes a moment to be drawn at all, and is well
   *  inside the window by then. */
  slides: number;
  /** At rest it's all there after this long. */
  rests: number;
  /** …and one coming from the camera after this much. */
  nearby: number;
  /** One that has just flown past the camera is back as it was, as the scroll turns: faded in anew, it was a large pale ghost. */
  returns: boolean;
  /** One that's taller than this share of the screen takes at least this long to be all there (0: as any other). */
  large: number;
  calmly: number;
  /** Where two rest one over the other they drift apart (composer.ts, parts). */
  parts: boolean;
  /** …over this long. */
  drifts: number;
  /** How strong it is at each share of the way there, as a power: faint for longer. */
  fainter: number;
  /** It grows to its size instead of fading in. */
  opens: boolean;
  /** Coming from the camera, one nobody has seen yet waits until it's no taller than this share of the screen (0: it doesn't). */
  first: number;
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

export const WAYS: Record<"a" | "b" | "c", Way> = {
  a: {
    far: 840,
    full: 470,
    leaves: 820,
    gone: 920,
    focus: 620,
    solid: 590,
    arrived: 641,
    lost: 656,
    over: 210,
    overNear: 130,
    steady: 1000,
    slides: 260,
    rests: 800,
    nearby: 35,
    returns: true,
    large: 0,
    calmly: 0,
    parts: true,
    drifts: 900,
    between: [70, 90],
    within: [
      [60, 72],
      [84, 96],
    ],
    lands: 0.13,
    turn: [380, 700],
    queue: [0, 0],
    apart: 800,
    covers: [0.16, 0.16],
    fainter: 1.5,
    opens: false,
    first: 0,
    more: 1,
  },
  b: {
    far: 900,
    full: 560,
    leaves: 850,
    gone: 960,
    focus: 660,
    solid: 590,
    arrived: 790,
    lost: 850,
    over: 190,
    overNear: 190,
    steady: 0,
    slides: 0,
    rests: 850,
    nearby: 190,
    returns: false,
    large: 0,
    calmly: 0,
    parts: false,
    drifts: 900,
    between: [100, 100],
    within: [
      [100, 112],
      [100, 112],
    ],
    lands: 0.13,
    turn: [600, 600],
    queue: [0, 0],
    apart: 0,
    fainter: 1.5,
    opens: false,
    first: 0.24,
    more: 3,
  },
  c: {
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
    slides: 0,
    rests: 850,
    nearby: 190,
    returns: false,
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
    fainter: 1.5,
    opens: true,
    first: 0,
    more: 1,
  },
};
