/**
 * Two other ways to compose the gallery (24 Dec), on trial next to the site's
 * own (look.ts). Both place several images at once at points along the scroll;
 * the composer fills in around them (composer.ts).
 *
 * `?look=b`, Scenes: page layouts, made by hand, that come together at one
 * point of the scroll and drift apart again, as one half of the gallery comes
 * closer and the other goes away.
 *
 * `?look=c`, Families: images of one project travelling together, a hand's
 * width apart, one just behind the other.
 */

/** Where an image stands on screen as the scene comes together: its middle, the screen's edges at -1 and 1 (up is 1), and its height as a share of the screen's. */
export type Spot = { x: number; y: number; h: number /** Upright, lying, or either. */; shape?: "tall" | "wide" };

export const SCENES_WIDE: Spot[][] = [
  // One large, two small beside it.
  [
    { x: -0.36, y: 0.02, h: 0.52, shape: "tall" },
    { x: 0.18, y: 0.34, h: 0.15 },
    { x: 0.52, y: -0.42, h: 0.21 },
  ],
  // A row that climbs.
  [
    { x: -0.68, y: -0.46, h: 0.28 },
    { x: -0.24, y: -0.1, h: 0.11 },
    { x: 0.2, y: 0.14, h: 0.2 },
    { x: 0.72, y: 0.3, h: 0.46, shape: "tall" },
  ],
  // Two that look at each other, one between and below.
  [
    { x: -0.56, y: 0.16, h: 0.4, shape: "tall" },
    { x: 0.56, y: 0.16, h: 0.4, shape: "tall" },
    { x: 0.02, y: -0.24, h: 0.17 },
  ],
  // Large and off the edge, a loose column by the middle.
  [
    { x: 0.88, y: -0.12, h: 0.56, shape: "tall" },
    { x: 0.12, y: 0.56, h: 0.13 },
    { x: 0.18, y: 0.02, h: 0.28 },
    { x: 0.08, y: -0.62, h: 0.12, shape: "wide" },
  ],
  // Wide in the middle, small ones at the corners.
  [
    { x: 0.08, y: 0.02, h: 0.38, shape: "wide" },
    { x: -0.76, y: 0.62, h: 0.2 },
    { x: 0.8, y: 0.6, h: 0.11 },
    { x: -0.6, y: -0.64, h: 0.12 },
    { x: 0.72, y: -0.6, h: 0.22 },
  ],
  // Seven, like a wall seen from across the room.
  [
    { x: -0.72, y: 0.4, h: 0.16 },
    { x: -0.38, y: -0.28, h: 0.44 },
    { x: -0.1, y: 0.46, h: 0.1 },
    { x: 0.12, y: -0.12, h: 0.18 },
    { x: 0.46, y: 0.36, h: 0.36 },
    { x: 0.56, y: -0.5, h: 0.11, shape: "wide" },
    { x: 0.88, y: -0.1, h: 0.24 },
  ],
  // Close together, low on the page.
  [
    { x: -0.16, y: -0.3, h: 0.44, shape: "tall" },
    { x: 0.2, y: -0.48, h: 0.24 },
    { x: 0.2, y: 0.02, h: 0.11, shape: "wide" },
  ],
  // A diagonal, far apart.
  [
    { x: -0.74, y: 0.52, h: 0.3 },
    { x: 0.06, y: 0.04, h: 0.2 },
    { x: 0.7, y: -0.4, h: 0.46, shape: "tall" },
  ],
  // One alone, a little off the middle.
  [
    { x: 0.2, y: 0, h: 0.5 },
    { x: -0.5, y: -0.5, h: 0.12 },
  ],
  // Six in two loose rows.
  [
    { x: -0.6, y: 0.4, h: 0.4 },
    { x: -0.06, y: 0.52, h: 0.12, shape: "wide" },
    { x: 0.46, y: 0.42, h: 0.24 },
    { x: -0.36, y: -0.46, h: 0.13 },
    { x: 0.14, y: -0.26, h: 0.42 },
    { x: 0.68, y: -0.46, h: 0.16 },
  ],
];

export const SCENES_TALL: Spot[][] = [
  // One large at the top, two small under it.
  [
    { x: -0.14, y: 0.4, h: 0.38, shape: "tall" },
    { x: 0.46, y: -0.2, h: 0.1 },
    { x: -0.34, y: -0.52, h: 0.2 },
  ],
  // The other way round.
  [
    { x: 0.14, y: -0.44, h: 0.38, shape: "tall" },
    { x: -0.42, y: 0.16, h: 0.11 },
    { x: 0.36, y: 0.52, h: 0.21 },
  ],
  // A staircase.
  [
    { x: -0.5, y: 0.6, h: 0.18 },
    { x: -0.06, y: 0.3, h: 0.09 },
    { x: 0.16, y: -0.14, h: 0.32 },
    { x: 0.4, y: -0.7, h: 0.15 },
  ],
  // Wide across the middle, one above and one below.
  [
    { x: 0, y: 0.04, h: 0.24, shape: "wide" },
    { x: -0.44, y: 0.6, h: 0.13 },
    { x: 0.4, y: -0.56, h: 0.3 },
  ],
  // Off both edges, one in the middle.
  [
    { x: -0.86, y: 0.36, h: 0.32, shape: "tall" },
    { x: 0.02, y: 0, h: 0.17 },
    { x: 0.86, y: -0.38, h: 0.32, shape: "tall" },
  ],
  // Five, two by two and one.
  [
    { x: -0.46, y: 0.6, h: 0.12 },
    { x: 0.36, y: 0.46, h: 0.3 },
    { x: -0.38, y: 0.04, h: 0.18 },
    { x: 0.46, y: -0.18, h: 0.1 },
    { x: -0.08, y: -0.6, h: 0.32 },
  ],
  // One alone.
  [
    { x: 0.08, y: 0.04, h: 0.4, shape: "tall" },
    { x: -0.6, y: -0.72, h: 0.1 },
  ],
];

/** How a family hangs: each one's middle, in heights of the first, and its height against the first's. */
export const FAMILIES: Spot[][] = [
  [
    { x: 0, y: 0, h: 1 },
    { x: 0.98, y: 0.22, h: 0.56 },
    { x: 0.86, y: -0.4, h: 0.3 },
  ],
  [
    { x: 0, y: 0, h: 1 },
    { x: -0.92, y: -0.24, h: 0.56 },
    { x: 0.78, y: 0.3, h: 0.3 },
  ],
  [
    { x: 0, y: 0, h: 1 },
    { x: 0.82, y: 0.2, h: 0.55 },
  ],
  [
    { x: 0, y: 0, h: 1 },
    { x: 0.16, y: -0.76, h: 0.36 },
    { x: 0.92, y: 0.2, h: 0.62 },
    { x: -0.7, y: 0.26, h: 0.24 },
  ],
  [
    { x: 0, y: 0, h: 1 },
    { x: 0.12, y: 0.86, h: 0.56 },
    { x: -0.16, y: -0.76, h: 0.3 },
  ],
];
