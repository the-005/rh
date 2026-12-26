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
 * c: no fading: it opens from a dot in the distance to its true size.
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
  /** One let in late, or coming from the camera, is all there after this much depth. */
  over: number;
  /** It grows to its size instead of fading in. */
  opens: boolean;
  /** Coming from the camera, one nobody has seen yet waits until it's no taller than this share of the screen (0: it doesn't). */
  first: number;
  /** So many more may be in sight: the farthest are hardly there yet. */
  more: number;
};

export const WAYS: Record<"a" | "b" | "c", Way> = {
  a: { far: 760, full: 450, leaves: 720, gone: 820, focus: 610, solid: 560, arrived: 660, lost: 700, over: 190, opens: false, first: 0, more: 1 },
  b: { far: 900, full: 560, leaves: 850, gone: 960, focus: 660, solid: 590, arrived: 790, lost: 850, over: 190, opens: false, first: 0.24, more: 3 },
  c: { far: 780, full: 430, leaves: 720, gone: 830, focus: 610, solid: 560, arrived: 660, lost: 700, over: 190, opens: true, first: 0, more: 1 },
};

/** With nothing moving through depth, one that was coming is all there after this long: pale, it looked like flicker. */
export const RESTS_MS = 850;
/** Next to each other on the way in, two are at least this far apart in depth: at one depth they appeared "all at once". */
export const BETWEEN = 100;
/** Fading in, how strong it is at each share of the way: faint for longer. */
export const FAINTER = 1.5;
