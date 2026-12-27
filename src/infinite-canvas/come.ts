/**
 * How images come into sight: each fades in at its true size, faint and far
 * first, clearer as it comes closer. How far one has come follows the depth it
 * travels (composer.ts, coming), and the clock at rest.
 *
 * Before (25 Dec) every image went from unseen to clearly there in a tenth of a
 * second, by the clock, however deep or large it was: "that image just popped
 * up out of nowhere", "this big thing should show up farther away". For an
 * evening they opened from a dot instead (26 Dec): on the site "growing from
 * the dust feels distracting". That version is on the branch arrivals-dot.
 */
export type Way = {
  /** First seen this deep, and all there from this deep. */
  far: number;
  full: number;
  /** Going away it stays as it is until here, and is gone there: past where others come in, or it blinked as the scroll turned. */
  leaves: number;
  gone: number;
  /** What the composer goes by: in view from here, solid, arrived, as good as gone. */
  focus: number;
  solid: number;
  arrived: number;
  lost: number;
  /** One let in late is all there after this much depth… */
  over: number;
  /** …or after this much if it's near by then… */
  overNear: number;
  /** …and at least as fast as it would at rest, over this long: late, near and large, it stood there pale. */
  steady: number;
  /** Dragged in over the edge it's all there this soon: it takes a moment to be drawn at all, and is well inside the
   *  window by then. */
  slides: number;
  /** At rest it's all there after this long. */
  rests: number;
  /** …and one coming from the camera after this much. */
  nearby: number;
  /** How strong it is at each share of the way there, as a power: faint for longer. */
  fainter: number;
  /** Next to each other on the way in, two are at least this far apart in depth: at one depth they appeared "all at once" (laptop and phone)… */
  between: [number, number];
  /** …and so are the images of one scene or family, from this to this. */
  within: [[number, number], [number, number]];
  /** So many more may be in sight: the farthest are hardly there yet. */
  more: number;
  /** A view covers at least this share of the screen (Rules.covers, laptop and phone). */
  covers: [number, number];
  /** Where a drag lands it covers this, and two may come into sight in this many milliseconds (TURNS; laptop and phone). */
  lands: number;
  turn: [number, number];
  /** Placed so that none covers another from this deep on (composer.ts, clear). */
  apart: number;
};

export const FADES: Way = {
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
  fainter: 1.5,
  between: [70, 90],
  within: [
    [60, 72],
    [84, 96],
  ],
  lands: 0.13,
  turn: [380, 700],
  apart: 800,
  covers: [0.16, 0.16],
  more: 1,
};
