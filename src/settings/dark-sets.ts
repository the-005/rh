/**
 * Two sets of colours to try for dark mode, beside today's (the "light and dark
 * mode" ticket: "refine the colours: greys, lines, hover states"; 26 Dec).
 * Only with ?dark=a or ?dark=b in the address, which also opens the site in
 * dark; without it nothing here runs and every colour is as it was.
 *
 * Blended text is drawn as an ink that turns into the colour you see (ink =
 * colour + ground), so each set is written as what the eye gets, with its
 * contrast on the set's own ground beside it.
 */
type DarkSet = {
  ground: string;
  /** Names, the menu, the counter; null: as today (#dddddd on the index, #eeeeee in the menu). */
  text: string | null;
  /** Kind, year, credits. */
  second: string;
  /** The rows you aren't on, and the "+2". */
  third: string;
  /** The played row's line, as a share of the text. */
  line: number;
  /** The menu's words at rest, and the ×. */
  rest: number;
  /** Research: the slider's line, and an image's place before it's in. */
  track: string;
  pictureGround: string;
};

const SETS: Record<string, DarkSet> = {
  // Today's ground, with every grey brought up until it can be read.
  a: {
    ground: "#111111",
    text: null,
    second: "#8c8c8c", // 5.6 (today #555555, 2.5)
    third: "#5a5a5a", // 2.7 (today #333333, 1.5)
    line: 0.35,
    rest: 0.62,
    track: "#5a5a5a",
    pictureGround: "#1c1c1c",
  },
  // The splash's black, with quieter text, so the pictures are the only light.
  b: {
    ground: "#000000",
    text: "#c8c8c8", // 12.6
    second: "#858585", // 5.7
    third: "#505050", // 2.6
    line: 0.35,
    rest: 0.62,
    track: "#4a4a4a",
    pictureGround: "#101010",
  },
};

const asked = new URLSearchParams(`${window.location.search}&${window.location.hash.slice(1)}`).get("dark");
export const DARK_SET: DarkSet | null = (asked && SETS[asked]) || null;

const ink = (seen: string, ground: string) =>
  `#${[1, 3, 5]
    .map((i) => Math.min(255, Number.parseInt(seen.slice(i, i + 2), 16) + Number.parseInt(ground.slice(i, i + 2), 16)))
    .map((c) => c.toString(16).padStart(2, "0"))
    .join("")}`;

/** The set's variables, which the stylesheets read with today's value as the fallback; all taken off in light. */
export function applyDarkSet(dark: boolean) {
  const set = DARK_SET;
  if (!set) return;
  const root = document.documentElement.style;
  const values: Record<string, string> = {
    "--ink-2": ink(set.second, set.ground),
    "--ink-3": ink(set.third, set.ground),
    "--line-strength": String(set.line),
    "--nav-rest": String(set.rest),
    "--close-rest": String(set.rest),
    "--track": set.track,
    "--focus-line": set.text ?? "#dddddd",
    "--picture-ground": set.pictureGround,
  };
  for (const [name, value] of Object.entries(values)) {
    if (dark) root.setProperty(name, value);
    else root.removeProperty(name);
  }
}
