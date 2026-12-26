import type { Texture } from "three";
import type { MediaItem } from "~/src/infinite-canvas/types";

export interface TransitionRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PendingTransition {
  rect: TransitionRect;
  startIndex: number;
  /** Registry key of the clicked plane (the same image URL can be shown by
   *  several planes at once, so the plane is addressed by identity, not URL). */
  sourceKey: string | null;
}

interface HeroTween {
  key: string;
  /** Screen-pixel rect measured from the project-page DOM. On the way in it is
   *  where the plane flies to; on the way out it is where it flies from. */
  target: TransitionRect;
  durationMs: number;
  /** "in" — canvas to the page. "out" — back to the plane's own canvas slot. */
  mode: "in" | "out";
  /** The page had taken the image over when this began, so it's at full strength
   *  whatever the plane last drew. */
  handed: boolean;
  done: boolean;
  onArrive: (() => void) | null;
}

/** Where the camera should ease to while the hero flies home, so the image it
 *  is returning to ends up centred rather than wherever you left it. */
interface CameraGoal {
  x: number;
  y: number;
  start: number;
  durationMs: number;
  /** Captured on the first frame that reads it, not at creation. */
  from: { x: number; y: number; driftX: number; driftY: number } | null;
}

let staged: string | null = null;
let pending: PendingTransition | null = null;
let heroTween: HeroTween | null = null;
/** The plane that flies, and the one that's hidden; "" for none. */
let heroKey = "";
let hiddenKey = "";
/** The one just clicked, until it flies. */
let openingKey = "";
/** True from click until the project page fully releases the canvas: freezes
 *  input, dims non-hero planes, and tints the scene background. */
let active = false;
/** On the way home, set once the rest of the canvas may fade back in, before
 *  the plane lands (the page decides when). */
let returning = false;
/** The other planes fade out for the one that flies (isDimmedPlane). */
let dimming = false;
/** After every change of the above. Every plane asks about them every frame,
 *  so what it asks is one comparison, the same with a flight and without. */
function settle(): void {
  heroKey = heroTween?.key ?? "";
  dimming = active && !returning && heroTween !== null;
}
let cameraGoal: CameraGoal | null = null;

/**
 * A project closes on whatever image you were looking at, and the plane you
 * opened it from takes that image home, and keeps it.
 */
const mediaOverrides = new Map<string, MediaItem>();
let swapWaiter: { key: string; item: MediaItem; onReady: () => void } | null = null;
/** Where the flying plane is on screen this frame, so a page closed before it
 *  has landed can send it back from there. */
let heroScreenRect: TransitionRect | null = null;

export function setHeroScreenRect(rect: TransitionRect | null): void {
  heroScreenRect = rect;
}

export function getHeroScreenRect(): TransitionRect | null {
  return heroScreenRect;
}

/** Put `item` on plane `key`; `onReady` fires once the plane is drawing it. */
export function swapTransitionSource(key: string, item: MediaItem, onReady: () => void): void {
  mediaOverrides.set(key, item);
  swapWaiter = { key, item, onReady };
}

export function getMediaOverride(key: string): MediaItem | null {
  return mediaOverrides.get(key) ?? null;
}

/** The plane calls this once it is drawing `item`; returns the waiter to fire, once. */
export function takeSwapWaiter(key: string, item: MediaItem): (() => void) | null {
  if (!swapWaiter || swapWaiter.key !== key || swapWaiter.item !== item) return null;
  const { onReady } = swapWaiter;
  swapWaiter = null;
  return onReady;
}

/** Called by the clicked MediaPlane, synchronously before onMediaClick fires. */
export function stageTransitionSource(key: string): void {
  staged = key;
}

export function setPendingTransition(rect: TransitionRect, startIndex: number): void {
  endRehearsal();
  pending = { rect, startIndex, sourceKey: staged };
  openingKey = staged ?? "";
  staged = null;
  active = true;
  returning = false;
  settle();
}

/** What was clicked. Reading it doesn't clear it: React may start a page's
 *  first render over, and the second try has to find it too. */
export function getPendingTransition(): PendingTransition | null {
  return pending;
}

/** The page is up and has it. */
export function clearPendingTransition(): void {
  pending = null;
}

/** Fly the source plane (in-scene) to the given screen rect. The plane itself
 *  performs the tween in its frame loop and stays pinned there afterwards.
 *  mode "out" reverses it: the plane re-pins to `target` (wherever the row has
 *  since carried the image) and flies home to the canvas slot it came from. */
export function beginHeroTween(
  key: string,
  target: TransitionRect,
  durationMs: number,
  onArrive: () => void,
  mode: "in" | "out" = "in"
): void {
  heroTween = { key, target, durationMs, mode, handed: key === hiddenKey, done: false, onArrive };
  openingKey = "";
  settle();
}

/**
 * A flight there and back that nobody sees, by a plane that's out of sight,
 * once, while the gallery rests (scene.tsx). The first of a visit runs code the
 * browser hasn't run yet, and it throws away the fast version it had made of
 * what every plane does each frame: on a phone the first flight's frames took
 * five times as long, and one was missed just as it set off. The second open
 * missed none. So the first one happens here.
 */
const REHEARSAL_MS = 20;
let rehearsing = false;
export const isRehearsing = (): boolean => rehearsing;
export function rehearseFlight(key: string, rect: TransitionRect): void {
  rehearsing = true;
  // The image a closed project leaves behind, asked about once.
  mediaOverrides.set("", {} as MediaItem);
  getMediaOverride("");
  mediaOverrides.delete("");
  // In as a real one, but to a place far outside the window (rect), and it's at
  // nothing until it sets off; back hidden.
  beginHeroTween(key, rect, REHEARSAL_MS, () => {
    hiddenKey = key;
    beginHeroTween(key, rect, REHEARSAL_MS, endRehearsal, "out");
  });
  moveHeroTarget({ ...rect });
}
/** Over, or cut short: a real one starts, or the gallery moves. */
export function endRehearsal(): void {
  if (!rehearsing) return;
  rehearsing = false;
  heroTween = null;
  hiddenKey = "";
  cameraGoal = null;
  heroScreenRect = null;
  settle();
}

/** The page's place for the image has moved under a plane still flying in, or
 *  pinned there until its file is in (the window resized, the phone turned). */
export function moveHeroTarget(target: TransitionRect): void {
  if (heroTween?.mode === "in") heroTween.target = target;
}

/** An image has just set off home, and the rest of the gallery isn't back yet:
 *  nothing that can wait should share these frames, its fastest. */
export const isHeroLeaving = (): boolean => heroTween !== null && heroTween.mode === "out" && !heroTween.done && !returning;

export function getHeroTween(key: string): HeroTween | null {
  return key === heroKey ? heroTween : null;
}

/** Hide the source plane once the overlay image is painted exactly over it. */
export function hideTransitionSource(key: string | null): void {
  hiddenKey = key ?? "";
}

export function isPlaneHidden(key: string): boolean {
  return key === hiddenKey;
}

/** Clicked, and its page isn't up yet (a frame or two): it keeps the strength it
 *  has. The cursor's hold on it ends with the click, and a faint one dimmed. */
export function isPlaneOpening(key: string): boolean {
  return key === openingKey;
}

/** Every plane except the flying hero fades out while a transition is active,
 *  until the page lets the canvas come back on the way home. */
export function isDimmedPlane(key: string): boolean {
  const other = key !== heroKey;
  return dimming ? other : false;
}

/** The rest of the canvas fades back in now, while the plane is still flying
 *  home; input stays frozen until it lands. */
export function returnCanvas(): void {
  returning = true;
  settle();
}

/** Whether the canvas is dimmed for a transition (the splash frame follows this). */
export function isCanvasDimmed(): boolean {
  return active && !returning;
}

/** Nudge the canvas so the returning plane lands in the middle of the screen. */
export function setCameraGoal(x: number, y: number, durationMs: number): void {
  cameraGoal = { x, y, start: performance.now(), durationMs, from: null };
}

export function getCameraGoal(): CameraGoal | null {
  return cameraGoal;
}

export function isCanvasFrozen(): boolean {
  return active;
}

/**
 * While the project page covers the canvas completely, the canvas stops
 * rendering: its frame loop and texture uploads were most of the main thread's
 * work during the zoom, and on a first visit they cost it frames. The page
 * pauses it once the arrival's handoff is done and resumes it before anything
 * that needs the canvas again (the exit's plane flight, any release).
 */
let canvasPaused = false;
const pauseListeners = new Set<(paused: boolean) => void>();

export function setCanvasPaused(paused: boolean): void {
  if (canvasPaused === paused) return;
  canvasPaused = paused;
  for (const listener of pauseListeners) listener(paused);
}

export function onCanvasPaused(listener: (paused: boolean) => void): () => void {
  pauseListeners.add(listener);
  // A canvas that mounts after the pause (a direct link) starts paused too.
  listener(canvasPaused);
  return () => pauseListeners.delete(listener);
}

/** Re-assert an in-flight transition on mount. StrictMode double-invokes effects,
 *  and the intervening cleanup runs releaseTransition — this undoes that. */
export function holdTransition(): void {
  active = true;
  returning = false;
  settle();
}

/**
 * A video between the gallery and its project page (?video=a, b): on the way
 * in, the picture that was clicked, on loan to the page until the film shows;
 * on the way home, the picture it's closed on, which its image keeps until its
 * loop plays there.
 */
export interface LentPicture {
  key: string;
  item: MediaItem;
  picture: HTMLCanvasElement | HTMLVideoElement;
  /** Where in the film it is, in seconds, or will be so much later. */
  at: (later?: number) => number;
  giveBack: () => void;
}
export interface HomePicture {
  key: string;
  item: MediaItem;
  picture: HTMLCanvasElement | HTMLVideoElement;
  /** Where in the film it is, in seconds. */
  at: () => number;
  /** Nobody shows it any more. */
  over: () => void;
  /** The gallery's, once it draws it. */
  texture?: Texture;
}
let lent: LentPicture | null = null;
let homePicture: HomePicture | null = null;
export function lendPicture(picture: LentPicture | null): void {
  lent?.giveBack();
  lent = picture;
}
export const getLentPicture = (): LentPicture | null => lent;
/** After the frame: React in development takes a page down and puts it up again in one go. */
const takeBackLater = () =>
  setTimeout(() => {
    if (!active) lendPicture(null);
  }, 0);
export function setHomePicture(picture: HomePicture | null): void {
  homePicture?.texture?.dispose();
  homePicture?.over();
  homePicture = picture;
}
export function getHomePicture(key: string): HomePicture | null {
  return homePicture?.key === key ? homePicture : null;
}
export function dropHomePicture(key: string): void {
  if (homePicture?.key === key) setHomePicture(null);
}

/** End the transition: un-hide, un-dim, un-freeze — the canvas comes back to life. */
export function releaseTransition(): void {
  staged = null;
  pending = null;
  heroTween = null;
  hiddenKey = "";
  openingKey = "";
  rehearsing = false;
  cameraGoal = null;
  swapWaiter = null;
  heroScreenRect = null;
  active = false;
  returning = false;
  if (lent) takeBackLater();
  settle();
  setCanvasPaused(false);
}
