import { KeyboardControls, Stats, useKeyboardControls } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import * as React from "react";
import * as THREE from "three";
import {
  endRehearsal,
  getCameraGoal,
  getHeroTween,
  getMediaOverride,
  isCanvasFrozen,
  setCameraGoal,
  isDimmedPlane,
  isHeroLeaving,
  isPlaneHidden,
  isPlaneOpening,
  isRehearsing,
  isCanvasDimmed,
  onCanvasPaused,
  rehearseFlight,
  setHeroScreenRect,
  stageTransitionSource,
  takeSwapWaiter,
} from "~/src/project/transition-origin";
import { type FrameClock, frameClock } from "~/src/frame-clock";
import { backgroundOf, getSettings, subscribeSettings } from "~/src/settings/store";
import { previewsMayPlay } from "~/src/splash/hold";
import { useIsTouchDevice } from "~/src/use-is-touch-device";
import { clamp, lerp } from "~/src/utils";
import {
  ARRIVE_FULL,
  ARRIVE_GONE,
  CHUNK_FADE_MARGIN,
  CHUNK_SIZE,
  FADE_IN_LATE_MS,
  FADE_IN_NEAR_MS,
  FADE_MS,
  INITIAL_CAMERA_Z,
  INVIS_THRESHOLD,
  KEYBOARD_SPEED,
  MAX_VELOCITY,
  MOTION_FRAME_MS,
  NEAR_FULL,
  NEAR_GONE,
  NEAR_PASS_MS,
  PACE_EASE_MS,
  PARALLAX_AMOUNT,
  RENDER_DISTANCE,
  REST_LEAVE_MS,
  REST_SETTLE_MS,
  REST_SPEED,
  TOUCH_AXIS_LOCK_PX,
  TOUCH_CATCH_MS,
  TOUCH_DEPTH_MAX,
  TOUCH_DEPTH_PER_PX,
  TOUCH_FLING_STALE_MS,
  TOUCH_FLING_WINDOW_MS,
  TOUCH_GLIDE_MAX_MS,
  TOUCH_GLIDE_MIN_MS,
  TOUCH_GLIDE_REACH_MS,
  TOUCH_GLIDE_SHED_MS,
  TOUCH_PAN_CALM,
  TOUCH_PAN_MAX_MS,
  TOUCH_PAN_PER_PX,
  TOUCH_PAN_REACH_MS,
  TOUCH_PINCH_PER_PX,
  TOUCH_SMOOTH_MS,
  VELOCITY_DECAY,
  VELOCITY_LERP,
  WHEEL_DEPTH_PER_PX,
  WHEEL_SMOOTH_MS,
} from "./constants";
import { Composer, type Eye, FOCUS, fogOf, type Run, rulesFor, throughFog } from "./composer";
import styles from "./style.module.css";
import { AS_BEFORE } from "./feel";
import { AT_ONCE, COME, COMPOSED, KIND } from "./look";
import { forgetPictures, type Hand, holdHand, pictureFor, pictureInstead, setScreenReach } from "./pictures";
import { decidePreviews, previewTexture, wantPreview } from "./previews";
import {
  getTexture,
  holdTexture,
  isLoaded,
  largeOf,
  setPool,
  TAKES_LARGE,
  uploadTextures,
  wantNow,
  wantSoon,
} from "./texture-manager";
import { askTilt, readTilt, startTilt } from "./tilt";
import type { ChunkData, InfiniteCanvasProps, MediaItem, PlaneData } from "./types";
import { drift, forgetLeftBehind, leaveBehind, pickUp, type Spaced, type SpacedState, spaceOut, UNSEEN } from "./spacing";
import { tuning } from "./tuning";
import {
  clearPlaneCache,
  generateChunkPlanesCached,
  getChunkCyclePositions,
  getChunkUpdateThrottleMs,
  latticeOffsets,
  latticeReach,
  shouldThrottleUpdate,
} from "./utils";
import { galleryScale, galleryShown, onGalleryCovered } from "./view-shrink";
import { type WheelFlow, wheelFlow } from "./wheel";

const PLANE_GEOMETRY = new THREE.PlaneGeometry(1, 1);

/** On trial: `?wheel=direct` moves through depth with the trackpad, not eased (WHEEL_DEPTH_PER_PX). */
const WHEEL_DIRECT = new URLSearchParams(window.location.search).get("wheel") === "direct";

/** Camera distance at which the flying hero plane parks — inside the fog-free
 *  zone and close enough that nothing meaningfully overlaps it. */
const HERO_DEPTH = 120;
/** A flight's first frames, drawn with the image still where it is: the page
 *  has just come up (or the gallery woken) and they run long, on a phone twice
 *  a frame's time. Its clock starts after them, as the zoom's does on its
 *  first drawn frame, or it set off with a leap of two or three steps. */
const FLIGHT_STILL_FRAMES = 2;
/** The first flight is rehearsed out of sight (rehearseFlight) once the gallery
 *  has rested this long; given up after so many frames, and tried again. */
const REHEARSE_AFTER_MS = 800;
const REHEARSE_FRAMES = 60;
const REHEARSE_TRIES = 5;
/** The way back from a project (the owner's pick of three, 25 Dec): the image's
 *  spot moves to the depths where images are at full strength and a middling
 *  size, so it always shrinks and always lands clearly. Back to its own depth,
 *  one near the camera grew on the way and one far off landed faint. */
const LAND_NEAR = 140;
const LAND_FAR = 230;
/** How far along the flight (and the camera with it) is at p of its time. */
const flightEase = (p: number) => (p >= 1 ? 1 : 1 - 2 ** (-10 * p));

/** Live positions/depths of mounted planes, for rest-time depth de-confliction. */
type PlaneRegistry = Map<string, { x: number; y: number; z: number; o: number }>;

/** The lattice's reach before 23 Dec: three cells each way, the last hidden. */
const BEFORE_REACH = { x: RENDER_DISTANCE + CHUNK_FADE_MARGIN, y: RENDER_DISTANCE + CHUNK_FADE_MARGIN };
const reachOf = (fov: number, size: { width: number; height: number }) =>
  AS_BEFORE ? BEFORE_REACH : latticeReach(Math.tan((fov * Math.PI) / 360), size.width / size.height);
/** Whether a cell is one of those in place; the last ring only fills up behind the scenes, as it was. */
const inReach = (dx: number, dy: number, reach: { x: number; y: number }) =>
  AS_BEFORE ? Math.max(Math.abs(dx), Math.abs(dy)) <= RENDER_DISTANCE : Math.abs(dx) <= reach.x && Math.abs(dy) <= reach.y;

/** An image another one slides over is gone over about this long. */
const MAKES_WAY_MS = KIND === "site" ? 30 : 100;
/** On a screen this many pixels tall the 1000px copy (a phone's 512px) is too small for an image standing large. */
const LARGE_FROM_PX = 1500;
/** Going sideways and through depth slower than this, in units a millisecond, it's a pan. */
const PANS_BELOW = 0.05;
/** The composer's images are put in place, and taken away, at most this often. */
const PLACE_EVERY_MS = 60;
/** A drag let go glides on for about its speed (a motion frame's) times this. */
const GLIDES_ON = 1 / VELOCITY_LERP + 1 / (1 - VELOCITY_DECAY);
/** An image's height, as the lattice's planes take theirs: one object each, so nothing redraws for it. */
const sizes = new WeakMap<Run, THREE.Vector3>();
const sizeOf = (run: Run) => {
  let size = sizes.get(run);
  // Its size changes only as it takes another picture (composer.ts, standIns), and then it's drawn anew.
  if (size?.x !== run.width || size.y !== run.height) {
    size = new THREE.Vector3(run.width, run.height, 1);
    sizes.set(run, size);
  }
  return size;
};
/** The unseen images are spaced out this often (spacing.ts)… */
const SPACE_EVERY_MS = 66;
/** …while the gallery moves, and this long after; then nothing changes any more until it moves again. */
const SPACE_AFTER_MS = 1000;
/** No frame for this long: the page was out of sight. */
const AWAY_MS = 1000;
/** The haze thins or thickens (spacing.ts) over about this long while the view is panned… */
const HAZE_PAN_MS = 400;
/** …more slowly while it scrolls, when images come out of it… */
const HAZE_SCROLL_MS = 4000;
/** …and quickly again as it comes to rest, slower than HAZE_STOP_PACE (units a millisecond) and slowing: hardly any
 *  come then, and that's the view the eye rests on. At rest it doesn't change. */
const HAZE_STOP_MS = 250;
const HAZE_STOP_PACE = 0.12;

/** The pointer moved more than this between press and release: a pan, not a click. */
const CLICK_SLOP_PX = 6;
/** An image showing less than this can't be clicked, and the cursor doesn't offer it. */
const CLICK_MIN_STRENGTH = 0.05;
/** The last touch stopped a gallery that was still gliding: that's what it was for, so its tap opens nothing (an iPhone list does the same). */
let caughtGlide = false;

/** How strongly an image shows against the page: its opacity, less what the fog takes. */
function strengthOf(mesh: THREE.Object3D, camera: THREE.Camera) {
  const material = (mesh as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined;
  if (!material || Array.isArray(material) || !mesh.visible || !mesh.parent) return 0;
  const depth = camera.position.z - mesh.parent.position.z;
  if (depth >= (camera as THREE.PerspectiveCamera).far) return 0;
  let top: THREE.Object3D = mesh;
  while (top.parent) top = top.parent;
  const fog = material.fog ? ((top as THREE.Scene).fog as THREE.Fog | null) : null;
  return material.opacity * (1 - (fog ? THREE.MathUtils.smoothstep(depth, fog.near, fog.far) : 0));
}

function getMeshScreenRect(mesh: THREE.Mesh, camera: THREE.Camera) {
  const pos = new THREE.Vector3();
  mesh.getWorldPosition(pos);
  const ws = new THREE.Vector3();
  mesh.getWorldScale(ws);
  const hw = ws.x / 2;
  const hh = ws.y / 2;
  const w = window.innerWidth;
  const h = window.innerHeight;
  const toScreen = (x: number, y: number, z: number) => {
    const v = new THREE.Vector3(x, y, z).project(camera);
    return { x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * h };
  };
  const tl = toScreen(pos.x - hw, pos.y + hh, pos.z);
  const br = toScreen(pos.x + hw, pos.y - hh, pos.z);
  return { x: tl.x, y: tl.y, width: br.x - tl.x, height: br.y - tl.y };
}

const KEYBOARD_MAP = [
  { name: "forward", keys: ["w", "W", "ArrowUp"] },
  { name: "backward", keys: ["s", "S", "ArrowDown"] },
  { name: "left", keys: ["a", "A", "ArrowLeft"] },
  { name: "right", keys: ["d", "D", "ArrowRight"] },
  { name: "up", keys: ["e", "E"] },
  { name: "down", keys: ["q", "Q"] },
];

type KeyboardKeys = {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
};

// Which images come toward you on scroll-up: those right of the screen's
// middle, or above it when the window is taller than it's wide (the owner,
// 7 Nov, for phones). The others go away.
const comesCloser = (pos: { x: number; y: number }, cam: CameraGridState) =>
  cam.portrait ? pos.y >= cam.camY : pos.x >= cam.camX;

/** How strongly an image this close to the camera shows, going by at this speed (NEAR_GONE, NEAR_FULL) or coming from
 *  behind it (ARRIVE_GONE, ARRIVE_FULL). At rest (1) nothing hangs in between. */
const nearStrength = (depth: number, rest: number, speed: number, arriving: boolean) => {
  const size = tuning.depthFadeNear / NEAR_FULL;
  const gone = size * (arriving ? ARRIVE_GONE : NEAR_GONE);
  const full = arriving ? size * ARRIVE_FULL : Math.max(tuning.depthFadeNear, gone + speed * NEAR_PASS_MS);
  const t = clamp((depth - gone) / (full - gone), 0, 1);
  return lerp(t * t * (3 - 2 * t), t > 0.5 ? 1 : 0, rest);
};

/** Flying past the camera one of the composer's fades for at least this long. In scenes and families, where they're
 *  large by then, a sixteenth of a second looked like a flicker (the owner, 25 Dec). */
const PASSES_MS = KIND === "site" ? NEAR_PASS_MS / 2 : 260;
/** …and over at least this much depth: as a scroll sets off, its speed isn't known yet. */
const PASSES_OVER = KIND === "site" ? 0 : 50;
/** The same for one of the composer's, which has its own two depths: from `gone` it starts to show, at `whole` it's all there. */
const passing = (depth: number, gone: number, whole: number, rest: number, speed: number) => {
  // As the fog does, the stretch it goes in shortens as the gallery slows (composer.ts, throughFog).
  const nearest = (gone + whole) / 2;
  const half = Math.min((whole - gone) / 2, 4 + 70 * speed);
  const from = nearest - half;
  const t = clamp((depth - from) / (Math.max(2 * half, PASSES_OVER, speed * PASSES_MS)), 0, 1);
  return lerp(t * t * (3 - 2 * t), depth > nearest ? 1 : 0, rest);
};

const getTouchDistance = (touches: Touch[]) => {
  if (touches.length < 2) return 0;
  const [t1, t2] = touches;
  const dx = t1.clientX - t2.clientX;
  const dy = t1.clientY - t2.clientY;
  return Math.sqrt(dx * dx + dy * dy);
};

type CameraGridState = {
  cx: number;
  cy: number;
  cz: number;
  camZ: number;
  camX: number;
  camY: number;
  /** The window is taller than it's wide: the gallery splits top/bottom, not left/right. */
  portrait: boolean;
  /** This frame's move through depth, applied to image depth offsets (not camera). */
  scrollDelta: number;
  /** How far this frame moves in all, through depth and sideways. */
  moved: number;
  /** How many cells of the lattice are in place around the camera's, each way (latticeReach). */
  reach: { x: number; y: number };
  /** The way it scrolls, or last did: down, as a visit starts. */
  down: boolean;
  /** How long this frame lasted, in milliseconds. */
  frameMs: number;
  /** How settled the gallery is, 0 while it moves to 1 at rest. */
  rest: number;
  /** Its speed through depth, eased, in units a millisecond. */
  pace: number;
  /** Running sum of all scrollDelta values since session start. Used to sync
   *  absoluteZOffset when a MediaPlane remounts after its chunk leaves/re-enters view. */
  cumulativeScroll: number;
};

/** Scratch vector for projecting the homeward plane to screen space. */
const SCREEN_PROBE = new THREE.Vector3();

function MediaPlane({
  run: placed,
  composer,
  position,
  scale,
  mediaPool,
  mediaIndex,
  depthPhase,
  chunkIndex,
  chunkCx,
  chunkCy,
  chunkCz,
  cameraGridRef,
  registryRef,
  spacedRef,
  onMediaClick,
  showLabel,
}: {
  /** The composer's image it draws (composer.ts), which has its place, depth and picture; without one it's the lattice's. */
  run?: Run;
  composer?: Composer | null;
  position: THREE.Vector3;
  scale: THREE.Vector3;
  mediaPool: MediaItem[];
  mediaIndex: number;
  depthPhase: number;
  chunkIndex: number;
  chunkCx: number;
  chunkCy: number;
  chunkCz: number;
  cameraGridRef: React.RefObject<CameraGridState>;
  registryRef: React.RefObject<PlaneRegistry>;
  spacedRef: React.RefObject<Map<string, Spaced>>;
  onMediaClick?: (item: MediaItem, rect: { x: number; y: number; width: number; height: number }) => void;
  showLabel?: boolean;
}) {
  const screenPixels = useThree((state) => state.size.height * state.viewport.dpr);
  const groupRef = React.useRef<THREE.Group>(null);
  const meshRef = React.useRef<THREE.Mesh>(null);
  const materialRef = React.useRef<THREE.MeshBasicMaterial>(null);
  const labelRef = React.useRef<THREE.Sprite>(null);

  const labelTexture = React.useMemo(() => {
    if (!showLabel) return null;
    const canvas = document.createElement("canvas");
    canvas.width = 192;
    canvas.height = 48;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = "rgba(220,60,0,0.85)";
    ctx.roundRect(2, 2, 188, 44, 6);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 22px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(`${chunkCx},${chunkCy},${chunkCz} #${chunkIndex}`, 96, 24);
    return new THREE.CanvasTexture(canvas);
  }, [showLabel, chunkCx, chunkCy, chunkIndex]);

  React.useEffect(
    () => () => {
      labelTexture?.dispose();
    },
    [labelTexture]
  );
  const regKey = placed ? placed.key : `${chunkCx},${chunkCy},${chunkCz},${chunkIndex}`;
  // Where it starts: where it was left, if the view has been here before
  // (spacing.ts), else its own depth, moved on by all the scroll so far.
  const [born] = React.useState(() => {
    const none = { turns: new Map(), seen: new Map(), unseenIn: null, pastHalf: false };
    if (placed) return { absoluteZOffset: placed.depth, ...none, cycle: 0, place: { x: placed.x, y: placed.y } };
    const cam = cameraGridRef.current;
    const first = getChunkCyclePositions(chunkCx, chunkCy, chunkCz, 0)[chunkIndex];
    const absoluteZOffset = depthPhase + cam.cumulativeScroll * (comesCloser(first, cam) ? 1 : -1);
    const back = AS_BEFORE ? undefined : pickUp(regKey, cam.cumulativeScroll, (place) => comesCloser(place, cam));
    const cycle = Math.floor((back?.absoluteZOffset ?? absoluteZOffset) / tuning.depthFadeEnd);
    // Its place in that cycle; until 23 Dec it came back at its first one's.
    const place = AS_BEFORE ? first : getChunkCyclePositions(chunkCx, chunkCy, chunkCz, cycle)[chunkIndex];
    return { absoluteZOffset, ...none, ...back, cycle, place };
  });
  const initialCycle = born.cycle;
  React.useEffect(() => {
    const registry = registryRef.current;
    return () => {
      registry.delete(regKey);
    };
  }, [regKey, registryRef]);

  const localState = React.useRef({
    opacity: 0,
    ready: false,
    absoluteZOffset: born.absoluteZOffset,
    lastCycle: initialCycle,
    // For the spacing while it's out of sight (spacing.ts).
    turns: born.turns as Map<number, number>,
    seen: born.seen as SpacedState["seen"],
    owed: 0,
    gain: 0,
    unseenIn: born.unseenIn as number | null,
    pastHalf: born.pastHalf,
    /** The media item whose texture has finished loading. */
    readyFor: null as MediaItem | null,
    /** Since its picture came, if it had to wait for it, in milliseconds; past FADE_IN_LATE_MS it no longer matters. */
    since: Number.POSITIVE_INFINITY,
    /** The depth cycle whose picture was last asked for ahead of time. */
    askedFor: initialCycle,
    /** Close to the camera, it came from behind it (nearStrength). */
    arrives: false,
    /** With a way to come in (come.ts): what the camera's side leaves of it, how far it has come to the cursor (hover) and
     *  back from a project (lit), and its size by its own (the composer's). */
    near: 0,
    held: 0,
    lit: 1,
    shows: 0,
    grown: 1,
    cycleX: born.place.x,
    cycleY: born.place.y,
  });

  // Its pictures, one per depth cycle, given so no two on screen are the same (pictures.ts).
  const [hand] = React.useState<Hand>(() => ({
    key: regKey,
    state: localState.current,
    now: -1,
    next: null,
    away: () => comesCloser({ x: localState.current.cycleX, y: localState.current.cycleY }, cameraGridRef.current),
  }));
  const pictureIn = (cycle: number) => {
    const own = (((mediaIndex + cycle) % mediaPool.length) + mediaPool.length) % mediaPool.length;
    if (AS_BEFORE) return own;
    const state = localState.current;
    const place = getChunkCyclePositions(chunkCx, chunkCy, chunkCz, cycle)[chunkIndex];
    return pictureFor(hand, cycle, own, mediaPool.length, place, state.absoluteZOffset - cycle * tuning.depthFadeEnd, (i) =>
      isLoaded(mediaPool[i])
    );
  };
  const [picture, setPicture] = React.useState(() => {
    if (placed) return placed.picture;
    hand.now = pictureIn(initialCycle);
    holdHand(hand);
    return hand.now;
  });
  React.useEffect(() => (placed ? undefined : holdHand(hand)), [hand, placed]);
  // A project closed on a different image than it opened on leaves that image
  // on this plane until the plane's next depth cycle.
  const [override, setOverride] = React.useState(() => getMediaOverride(regKey, initialCycle));
  const media = override ?? mediaPool[picture];
  // Standing large it takes a larger copy, where the screen has the pixels for
  // it, as soon as that's there; until then the usual one. (It waited for it at
  // first, and came up late and pale.)
  const sharpRef = React.useRef<THREE.Texture | null>(null);
  const sharper = TAKES_LARGE && !override && placed?.size === "large" && screenPixels > LARGE_FROM_PX ? media : null;
  React.useEffect(() => {
    if (!sharper) return;
    const large = largeOf(sharper);
    const letGo = holdTexture(large);
    getTexture(large, (tex) => {
      sharpRef.current = tex;
    });
    return () => {
      sharpRef.current = null;
      letGo();
    };
  }, [sharper]);

  // Lent to the spacing (spacing.ts), which moves it in depth while nobody can see it.
  React.useEffect(() => {
    if (placed) return;
    const spaced = spacedRef.current;
    const state = localState.current;
    const places = new Map<number, { x: number; y: number }>();
    spaced.set(regKey, {
      state,
      cx: chunkCx,
      cy: chunkCy,
      height: scale.y,
      aspect: (cycle) => {
        const { width, height } = mediaPool[hand.next?.cycle === cycle ? hand.next.picture : hand.now];
        return width && height ? width / height : 1;
      },
      ready: (cycle) =>
        (hand.next?.cycle === cycle || cycle === state.lastCycle) &&
        isLoaded(mediaPool[cycle === state.lastCycle ? hand.now : (hand.next?.picture ?? hand.now)]),
      place: (cycle) => {
        let place = places.get(cycle);
        if (!place) {
          if (places.size > 4) places.clear();
          place = getChunkCyclePositions(chunkCx, chunkCy, chunkCz, cycle)[chunkIndex];
          places.set(cycle, place);
        }
        return place;
      },
      soon: (next) => {
        const cycle = state.lastCycle + (next ? 1 : 0);
        // Its next picture isn't given yet, or a closed project's image is on it.
        if ((next && hand.next?.cycle !== cycle) || getMediaOverride(regKey, cycle)) return;
        const has = next && hand.next ? hand.next.picture : hand.now;
        const place = getChunkCyclePositions(chunkCx, chunkCy, chunkCz, cycle)[chunkIndex];
        const depth = state.absoluteZOffset - cycle * tuning.depthFadeEnd;
        const instead = pictureInstead(hand, cycle, has, mediaPool.length, place, depth, (i) => isLoaded(mediaPool[i]));
        if (instead === null) return;
        getTexture(mediaPool[instead]);
        wantSoon(mediaPool[instead]);
        if (next && hand.next) hand.next.picture = instead;
        else {
          hand.now = instead;
          setPicture(instead);
        }
      },
    });
    return () => {
      spaced.delete(regKey);
      const { absoluteZOffset, cycleX, cycleY } = state;
      const cam = cameraGridRef.current;
      leaveBehind(regKey, { ...state, absoluteZOffset }, cam.cumulativeScroll, comesCloser({ x: cycleX, y: cycleY }, cam));
    };
  }, [placed, regKey, spacedRef, cameraGridRef, chunkCx, chunkCy, chunkCz, chunkIndex, hand, mediaPool, scale]);

  const [texture, setTexture] = React.useState<THREE.Texture | null>(null);
  const [isReady, setIsReady] = React.useState(false);

  const heroRunRef = React.useRef<{
    start: number;
    /** Frames still to draw before it sets off (FLIGHT_STILL_FRAMES). */
    still: number;
    mode: "in" | "out";
    aspect: number;
    from: { x: number; y: number; z: number; h: number; o: number };
    to: { x: number; y: number; z: number; h: number; o: number };
  } | null>(null);

  // This frame's scroll, applied to the image's depth. The gallery splits
  // through the middle of the screen: on scroll-up the images on one side zoom
  // in and the others zoom out (comesCloser) — re-evaluated against the camera
  // every frame (intentional feature: planes flip direction when the camera
  // pans past them, or the window turns).
  const advance = () => {
    const state = localState.current;
    // The composer moves its own, once and for all (SceneController).
    if (placed) {
      state.absoluteZOffset = placed.depth;
      // Two that rest one over the other drift apart (composer.ts, parts).
      state.cycleX = placed.x;
      state.cycleY = placed.y;
      return;
    }
    const cam = cameraGridRef.current;
    if (Math.abs(cam.scrollDelta) > 0.00001)
      state.absoluteZOffset += cam.scrollDelta * (comesCloser({ x: state.cycleX, y: state.cycleY }, cam) ? 1 : -1);
    if (!AS_BEFORE && cam.moved > 0.00001) state.absoluteZOffset += drift(state, cam.moved, cam.frameMs);

    // Snap opacity to 0 and swap image whenever the plane crosses a depth cycle boundary.
    // Also relocate to a new random position within the chunk — deterministic per cycle
    // so scrolling back restores the exact same position (reversibility preserved).
    const newCycle = Math.floor(state.absoluteZOffset / tuning.depthFadeEnd);
    if (newCycle !== state.lastCycle) {
      state.lastCycle = newCycle;
      state.opacity = 0;
      hand.now = pictureIn(newCycle);
      hand.next = null;
      setPicture(hand.now);
      const pos = getChunkCyclePositions(chunkCx, chunkCy, chunkCz, newCycle)[chunkIndex];
      state.cycleX = pos.x;
      state.cycleY = pos.y;
    }
  };

  // How deep it is: a lattice image goes round, a composed one goes on past the fog, or behind the camera.
  const depthNow = () => {
    const { absoluteZOffset } = localState.current;
    if (placed) return absoluteZOffset;
    return ((absoluteZOffset % tuning.depthFadeEnd) + tuning.depthFadeEnd) % tuning.depthFadeEnd;
  };

  useFrame((_state) => {
    const material = materialRef.current;
    const mesh = meshRef.current;
    const state = localState.current;

    let heroTw = getHeroTween(regKey);
    // Its depth moves with the scroll whether or not its picture has arrived
    // (23 Dec). It used to wait for the picture first: coming round to the
    // camera with one that hadn't loaded, an image stopped there, unseen, and
    // while a visitor scrolled during loading they piled up (23 to 51 of them).
    // The pictures came in while the gallery rested, and the next scroll let
    // them all go together (the owner: "if you are stationary for some seconds,
    // when you start scrolling again a bundle of them appear all at once").
    if (!AS_BEFORE && !heroTw) {
      advance();
      const depth = depthNow();
      // Out of sight and going away, it comes round to the camera next, with
      // its next picture: asked for now, about a second ahead at full speed.
      // By the way it last scrolled, not only while it does: at the first move
      // of a visit seventy asked at once, and their arrivals held up a phone's
      // first swipe for 50 to 100ms. Asked for at rest, they trickle in.
      const cam = cameraGridRef.current;
      const away = comesCloser({ x: state.cycleX, y: state.cycleY }, cam) === cam.down;
      if (!placed && depth > UNSEEN && away && state.askedFor !== state.lastCycle + 1) {
        state.askedFor = state.lastCycle + 1;
        const place = getChunkCyclePositions(chunkCx, chunkCy, chunkCz, state.askedFor)[chunkIndex];
        hand.next = { cycle: state.askedFor, picture: pictureIn(state.askedFor), x: place.x, y: place.y };
        const next = mediaPool[hand.next.picture];
        getTexture(next);
        if (cam.scrollDelta) wantSoon(next);
      }
      // Nothing drawn yet: others needn't keep clear of it (the registry below).
      if (!mesh) registryRef.current.set(regKey, { x: state.cycleX, y: state.cycleY, z: depth, o: 0 });
    }

    const wanted = getMediaOverride(regKey, state.lastCycle);
    if (wanted !== override) setOverride(wanted);
    // Still waiting for its image while on screen (near enough, in front of
    // the fog, within the view), or carrying a closing project's image: its
    // download goes next (texture-manager.ts). Then those beside the window,
    // a pan away; the rest wait their turn.
    if (state.readyFor !== media) {
      const cam = cameraGridRef.current;
      const camera = _state.camera as THREE.PerspectiveCamera;
      const z = depthNow();
      const reach = z * Math.tan((camera.fov * Math.PI) / 360) + (placed ? Math.max(placed.width, placed.height) / 2 : tuning.maxSize);
      const near =
        (placed !== undefined || inReach(chunkCx - cam.cx, chunkCy - cam.cy, cam.reach)) &&
        z < ((_state.scene.fog as THREE.Fog | null)?.far ?? Number.POSITIVE_INFINITY);
      const onScreen =
        near && Math.abs(state.cycleX - cam.camX) < reach * camera.aspect && Math.abs(state.cycleY - cam.camY) < reach;
      if (wanted || onScreen) wantNow(media);
      else if (near && !AS_BEFORE) wantSoon(media);
    }
    if (sharper && !sharpRef.current && state.readyFor === media) wantSoon(largeOf(sharper));
    if (sharpRef.current && material && !heroTw && material.map === texture && state.readyFor === media) material.map = sharpRef.current;
    if (!material || !mesh) return;
    // Tell a waiting project page the swap is on screen: this plane's texture is
    // the override's, loaded and bound.
    if (wanted && media === wanted && state.readyFor === wanted && texture && material.map === texture) {
      takeSwapWaiter(regKey, wanted)?.();
      // The page has just sent it home, from here: read again, or this frame
      // still draws it pinned where it flew in to, a thumbnail for one frame
      // between the full-height image and the flight.
      heroTw = getHeroTween(regKey);
    }

    // Hero flight: this plane was clicked and the project page asked it to fly
    // to its measured DOM slot. The plane itself carries the whole transition —
    // same texture, same object, tweening bounds like the persistent-plane
    // pattern — and stays pinned at the slot until the DOM takes over.
    if (heroTw) {
      const now = performance.now();
      let run = heroRunRef.current;
      const r = heroTw.target;
      // The page's rect for this image, in world units at the parked depth.
      const slotNow = () => {
        const cam = _state.camera as THREE.PerspectiveCamera;
        const { width: vw, height: vh } = _state.size;
        const worldPerPx = (2 * HERO_DEPTH * Math.tan((cam.fov * Math.PI) / 360)) / vh;
        return {
          x: cam.position.x + (r.x + r.width / 2 - vw / 2) * worldPerPx,
          y: cam.position.y - (r.y + r.height / 2 - vh / 2) * worldPerPx,
          z: INITIAL_CAMERA_Z - HERO_DEPTH,
          h: r.height * worldPerPx,
          o: 1,
        };
      };
      if (!run || run.mode !== heroTw.mode) {
        // As the click on it does.
        if (isRehearsing()) getMeshScreenRect(mesh, _state.camera);
        let zOff = depthNow();
        const homeward = heroTw.mode === "out" && !isRehearsing();
        if (homeward) {
          let at = clamp(zOff, LAND_NEAR, LAND_FAR);
          // The composer's keeps its depth there, and lands clear of the others.
          if (placed && composer) {
            const cam = _state.camera as THREE.PerspectiveCamera;
            const halfY = Math.tan((cam.fov * Math.PI) / 360);
            const halfX = (halfY * _state.size.width) / _state.size.height;
            at = composer.landing(placed, Math.max(at, placed.whole), { x: placed.x, y: placed.y, halfX, halfY });
            placed.depth = at;
            if (COME) {
              placed.come = 1;
              state.grown = 1;
            }
          }
          state.absoluteZOffset += at - zOff;
          zOff = at;
        }
        const slot = slotNow();
        // Turned back before it landed (Escape mid-flight): from as strong as it is.
        if (heroTw.mode === "out" && mesh.visible && !heroTw.handed) slot.o = state.opacity;
        // The canvas slot this plane belongs to. cycleX/cycleY and the depth
        // offset stop updating the moment this branch takes over, so they still
        // hold the position the plane had when it was clicked — that is home.
        const home = {
          x: state.cycleX,
          y: state.cycleY,
          z: INITIAL_CAMERA_Z - zOff,
          h: homeward && COME ? scale.y : (run?.from.h ?? mesh.scale.y),
          o: homeward ? 1 : (run?.from.o ?? material.opacity),
        };
        run = heroRunRef.current = {
          start: now,
          still: FLIGHT_STILL_FRAMES,
          mode: heroTw.mode,
          // On the way out the image may not be the one that flew in, so take
          // the aspect from the page's rect. On the way in, from the mesh.
          aspect:
            heroTw.mode === "out" && r.height > 0
              ? r.width / r.height
              : (run?.aspect ?? (mesh.scale.y !== 0 ? mesh.scale.x / mesh.scale.y : 1)),
          from: heroTw.mode === "out" ? slot : home,
          to: heroTw.mode === "out" ? home : slot,
        };
      }

      if (run.still >= 0) {
        run.start = now;
        // Flying home: bring the canvas with it, so the plane lands centred
        // rather than back at whatever corner you happened to leave it in.
        if (run.still === 0 && run.mode === "out") setCameraGoal(run.to.x, run.to.y, heroTw.durationMs);
        run.still--;
      }

      // The window can change size, or the phone turn, on the way in, and the
      // page's place for it moves with it (moveHeroTarget).
      if (run.mode === "in") run.to = slotNow();

      // Flying to or from the project page: the still, which the page shows.
      if (texture && material.map !== texture) material.map = texture;
      const p = Math.min(1, (now - run.start) / heroTw.durationMs);
      const e = flightEase(p);
      const group = groupRef.current;
      if (group) {
        group.position.set(lerp(run.from.x, run.to.x, e), lerp(run.from.y, run.to.y, e), lerp(run.from.z, run.to.z, e));
      }
      const h = lerp(run.from.h, run.to.h, e);
      mesh.scale.set(h * run.aspect, h, 1);
      // Publish where the plane is on screen: the page sends it back from there
      // when it's closed before the plane has landed.
      if (group) {
        const cam = _state.camera as THREE.PerspectiveCamera;
        const { width: vw, height: vh } = _state.size;
        SCREEN_PROBE.copy(group.position).project(cam);
        const dist = cam.position.z - group.position.z;
        const pxH = (h / (2 * dist * Math.tan((cam.fov * Math.PI) / 360))) * vh;
        const pxW = pxH * run.aspect;
        const cx = ((SCREEN_PROBE.x + 1) / 2) * vw;
        const cy = ((1 - SCREEN_PROBE.y) / 2) * vh;
        setHeroScreenRect({ x: cx - pxW / 2, y: cy - pxH / 2, width: pxW, height: pxH });
      }
      mesh.renderOrder = 1000;

      const hidden = isPlaneHidden(regKey);
      state.opacity = hidden || isRehearsing() ? 0 : run.mode === "out" ? lerp(run.from.o, run.to.o, e) : lerp(run.from.o, 1, Math.min(1, p * 2.5));
      material.opacity = state.opacity;
      mesh.visible = !hidden;
      if (labelRef.current) labelRef.current.visible = false;
      registryRef.current.set(regKey, { x: run.to.x, y: run.to.y, z: 0, o: 0 });

      if (p >= 1 && !heroTw.done) {
        heroTw.done = true;
        heroTw.onArrive?.();
      }
      return;
    }
    if (heroRunRef.current) heroRunRef.current = null;
    if (mesh.renderOrder !== 0) mesh.renderOrder = 0;

    // zOffset is the image's depth from the camera within [0, DEPTH_FADE_END).
    if (AS_BEFORE) advance();
    const { scrollDelta } = cameraGridRef.current;
    const { depthFadeEnd, depthFadeStart, depthFadeNear } = tuning;
    const zOffset = depthNow();

    const effectiveZ = INITIAL_CAMERA_Z - zOffset;
    const group = groupRef.current;
    if (group) {
      group.position.x = state.cycleX;
      group.position.y = state.cycleY;
      group.position.z = effectiveZ;
    }

    const cam = cameraGridRef.current;
    const absDepth = zOffset;

    if (zOffset > depthFadeEnd + 50 || zOffset <= 0) {
      state.opacity = 0;
      material.opacity = 0;
      material.depthWrite = false;
      mesh.visible = false;
      registryRef.current.set(regKey, { x: state.cycleX, y: state.cycleY, z: zOffset, o: 0 });
      return;
    }

    const gridFade = placed || inReach(chunkCx - cam.cx, chunkCy - cam.cy, cam.reach) ? 1 : 0;

    // The composer's fade in the fog, and come into focus as the gallery rests.
    const farFade = placed
      ? Math.sqrt(lerp(throughFog(absDepth, cam.pace), absDepth < FOCUS ? 1 : 0, cam.rest))
      : absDepth <= depthFadeStart
        ? 1
        : Math.max(0, 1 - (absDepth - depthFadeStart) / Math.max(depthFadeEnd - depthFadeStart, 0.0001));
    // Close to the camera it keeps the way it came there until it's clear of it.
    // By the way it goes now, one that a pan took across the middle, or that
    // turned back with the scroll, came up on the spot or was gone, half a window tall.
    if (absDepth >= ARRIVE_FULL) state.arrives = false;
    else if (absDepth <= NEAR_GONE) state.arrives = true;
    const nearFade = placed
      ? passing(absDepth, placed.gone, placed.whole, cam.rest, cam.pace)
      : AS_BEFORE
        ? Math.min(1, absDepth / depthFadeNear) ** 2
        : nearStrength(absDepth, cam.rest, cam.pace, state.arrives);
    // One that had to wait for its picture comes up slowly.
    const late = AS_BEFORE ? 1 : Math.min(1, state.since / FADE_IN_LATE_MS);
    if (late < 1) state.since += cam.frameMs;
    const byDepth = Math.min(gridFade, nearFade * farFade * farFade) * late * late * (3 - 2 * late);
    // The composer's step back where another slides over them, and stay out for a pass they missed (composer.ts).
    const naturalTarget = !placed || !composer ? byDepth : placed.on && !placed.out ? byDepth * placed.clear * composer.rising(placed) : 0;

    // While the project-page overlay owns this image, the plane vanishes instantly
    // (the overlay <img> is painted exactly over it) and fades back in on release.
    // Non-hero planes fade out softly while a transition is in flight.
    const hidden = isPlaneHidden(regKey);
    if (hidden) state.opacity = 0;

    const hovered = hoveredImage !== null && hoveredImage === mesh && (!placed || placed.here);
    const target =
      hidden || isDimmedPlane(regKey)
        ? 0
        : hovered
          ? naturalTarget + (1 - naturalTarget) * HOVER_GAIN * (AS_BEFORE ? 1 : nearFade)
          : naturalTarget;
    if (isPlaneOpening(regKey)) {
      // As it is, until it flies.
    } else if (COME && placed && composer) {
      // How it comes into sight follows its depth (come.ts, composer.ts). The rest as below: past the camera with its
      // depth, to full strength under the cursor, out of sight while a project is open.
      const ease = (over: number) => 1 - Math.exp(-cam.frameMs / over);
      state.near = lerp(
        state.near,
        nearFade,
        ease(nearFade > state.near && absDepth < 1.6 * placed.whole ? FADE_IN_NEAR_MS : FADE_MS)
      );
      if (cam.rest <= 0.5) state.near = Math.min(state.near, nearFade);
      const dark = hidden || isDimmedPlane(regKey);
      state.lit = hidden ? 0 : lerp(state.lit, dark ? 0 : 1, ease(FADE_MS));
      if (!dark) {
        const halfY = Math.tan(((_state.camera as THREE.PerspectiveCamera).fov * Math.PI) / 360);
        const { strength, size } = composer.coming(placed, nearFade, cam.rest, cam.frameMs, halfY);
        state.held = lerp(state.held, hovered ? HOVER_GAIN : 0, ease(FADE_MS));
        state.shows = strength > 0 ? state.near * lerp(strength, 1, state.held) : 0;
        state.grown = size;
      }
      state.opacity = state.shows * state.lit;
    } else if (AS_BEFORE) {
      state.opacity = target < INVIS_THRESHOLD && state.opacity < INVIS_THRESHOLD ? 0 : lerp(state.opacity, target, 0.1);
    } else {
      const fromCamera = target > state.opacity && absDepth < (placed ? 1.6 * placed.whole : 2 * ARRIVE_FULL) && !hovered;
      const share = 1 - Math.exp(-cam.frameMs / (fromCamera ? FADE_IN_NEAR_MS : FADE_MS));
      state.opacity = target < INVIS_THRESHOLD && state.opacity < INVIS_THRESHOLD ? 0 : lerp(state.opacity, target, share);
      // Making way for one that slides over it, it goes at once.
      if (placed && placed.clear < state.opacity) state.opacity = Math.max(placed.clear, state.opacity * Math.exp(-cam.frameMs / MAKES_WAY_MS));
      // Passing the camera it goes with its depth, not after it: late, it was
      // still there, and huge. The one under the cursor too (the owner, 24 Dec):
      // kept at full strength, it swelled over most of the window.
      if (placed && KIND !== "site") state.opacity = Math.min(state.opacity, cam.rest > 0.5 ? 1 : nearFade);
      else if (absDepth < (placed ? placed.whole : depthFadeNear))
        state.opacity = Math.min(state.opacity, Math.max(nearFade, state.opacity * Math.exp(-cam.frameMs / FADE_MS)));
    }

    // They come into sight one after another.
    if (placed && composer && !COME && !hidden && !isDimmedPlane(regKey))
      state.opacity = composer.show(placed, state.opacity, naturalTarget);

    material.opacity = state.opacity;
    const isVisible = state.opacity > INVIS_THRESHOLD;
    mesh.visible = isVisible;
    if (labelRef.current) labelRef.current.visible = isVisible;

    // A video with a preview plays it (previews.ts): the nearest, most visible
    // few do; a closed project's image (an override) keeps the still, which the
    // swap home waits for.
    if (media.preview && texture) {
      // Only on screen: a plane off it (but still in the scene) doesn't play.
      const at = mesh.matrixWorld.elements;
      SCREEN_PROBE.set(at[12], at[13], at[14]).project(_state.camera);
      const onScreen = SCREEN_PROBE.z < 1 && Math.abs(SCREEN_PROBE.x) < 1.1 && Math.abs(SCREEN_PROBE.y) < 1.1;
      const allowed = isVisible && onScreen && !wanted && galleryShown() && previewsMayPlay();
      if (allowed) {
        const cam = _state.camera.position;
        const distance = Math.max(1, Math.hypot(at[12] - cam.x, at[13] - cam.y, at[14] - cam.z));
        wantPreview(media.preview, (state.opacity * displayScale.y) / distance);
      }
      const shown = (allowed && previewTexture(media.preview)) || texture;
      if (material.map !== shown) material.map = shown;
    }

    // Shrinking away as the index opens, or growing back (view-shrink.ts).
    const viewScale = galleryScale(regKey, zOffset) * state.grown;
    mesh.scale.set(displayScale.x * viewScale, displayScale.y * viewScale, 1);

    // Depth de-confliction. Camera-relative direction flips mean two nearby
    // planes can drift to identical depths and then move in lockstep — welded
    // on screen with no parallax separation. While the canvas is at rest, ease
    // any visible same-depth XY-overlapping pair apart in depth.
    const registry = registryRef.current;
    registry.set(regKey, { x: state.cycleX, y: state.cycleY, z: zOffset, o: state.opacity });
    // The composer's never lie over each other, and stay where they are.
    if (!placed && Math.abs(scrollDelta) < 0.01 && state.opacity > 0.05) {
      for (const [k, q] of registry) {
        if (k === regKey || q.o <= 0.05) continue;
        if (Math.abs(q.x - state.cycleX) > 60 || Math.abs(q.y - state.cycleY) > 60) continue;
        let dz = zOffset - q.z;
        dz -= Math.round(dz / depthFadeEnd) * depthFadeEnd;
        if (Math.abs(dz) < 50) {
          // Push away from the neighbor; ties broken by key so both planes
          // don't chase each other in the same direction.
          state.absoluteZOffset += (dz !== 0 ? Math.sign(dz) : regKey > k ? 1 : -1) * 0.6;
          break;
        }
      }
    }
  });

  const displayScale = React.useMemo(() => {
    if (media.width && media.height) {
      const aspect = media.width / media.height;
      return new THREE.Vector3(scale.y * aspect, scale.y, 1);
    }
    return scale;
  }, [media.width, media.height, scale]);

  React.useEffect(() => {
    const state = localState.current;
    state.ready = false;
    state.opacity = 0;
    setIsReady(false);

    const material = materialRef.current;
    if (material) {
      material.opacity = 0;
      material.depthWrite = false;
      material.map = null;
    }

    let atOnce = true;
    const tex = getTexture(media, () => {
      state.ready = true;
      state.readyFor = media;
      state.since = atOnce ? Number.POSITIVE_INFINITY : 0;
      setIsReady(true);
    });
    atOnce = false;
    setTexture(tex);
  }, [media]);

  React.useEffect(() => {
    const material = materialRef.current;
    const mesh = meshRef.current;
    const state = localState.current;

    if (!material || !mesh || !texture || !isReady || !state.ready) return;

    material.map = texture;
    material.opacity = state.opacity;
    mesh.scale.copy(displayScale);
  }, [displayScale, texture, isReady]);

  if (!texture || !isReady) return null;

  return (
    <group ref={groupRef} position={position}>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: Three.js mesh is not a DOM element */}
      <mesh
        ref={meshRef}
        scale={displayScale}
        visible={false}
        geometry={PLANE_GEOMETRY}
        // What the canvas's cursor looks for (imageUnder).
        userData={{ clickable: true, run: placed }}
        onClick={(e) => {
          const mesh = meshRef.current;
          const mat = materialRef.current;
          // One image at a time: a double click, or a second image clicked in
          // the moment before the page is up, opened that one as well.
          if (!mesh || !onMediaClick || !galleryShown() || isCanvasFrozen()) return;

          // A press that moved is a pan that happened to end where it began, not
          // a click; on a touch screen the browser tells the two apart itself
          // (asked of the screen too: Safari calls a tap's click a mouse's).
          const { pointerType } = e.nativeEvent as unknown as PointerEvent;
          const touched = pointerType === "touch" || window.matchMedia("(pointer: coarse)").matches;
          if (!AS_BEFORE && !touched && e.delta > CLICK_SLOP_PX) return;
          if (touched && caughtGlide) return;
          // Nor can an image nobody sees be clicked: lost in the fog it still lay
          // under the pointer, and one click in nine on empty white opened one.
          if (!AS_BEFORE && strengthOf(mesh, e.camera) < CLICK_MIN_STRENGTH) return;

          // depthTest is off, so the visually topmost image may not be the closest in 3D.
          // Yield to any intersected mesh with meaningfully higher opacity (more visible).
          const visible = (object: THREE.Object3D) => {
            if (!AS_BEFORE) return strengthOf(object, e.camera);
            const m = (object as THREE.Mesh).material;
            return Array.isArray(m) ? 0 : ((m as THREE.MeshBasicMaterial).opacity ?? 0);
          };
          const mine = AS_BEFORE ? (mat?.opacity ?? 0) : visible(mesh);
          const shouldDefer = e.intersections.some((hit) => hit.object !== mesh && visible(hit.object) > mine + 0.05);
          if (shouldDefer) return;

          e.stopPropagation();
          stageTransitionSource(regKey);
          onMediaClick(media, getMeshScreenRect(mesh, e.camera));
        }}
      >
        {/* The composer's images fade in the fog by their opacity (farFade), so they can come into focus at rest. */}
        <meshBasicMaterial ref={materialRef} transparent opacity={0} side={THREE.DoubleSide} depthTest={false} fog={!placed} />
      </mesh>
      {showLabel && labelTexture && (
        <sprite ref={labelRef} visible={false} position={[0, displayScale.y / 2 + 3, 0]} scale={[12, 3, 1]}>
          <spriteMaterial map={labelTexture} transparent depthTest={false} />
        </sprite>
      )}
    </group>
  );
}

const SPLASH_HEIGHT = 40;
/** How deep the splash's image starts: where it fills the window, as the video did (object-fit: cover). */
const splashDepth = (aspect: number, viewportAspect: number, tanHalfFov: number) =>
  aspect >= viewportAspect ? SPLASH_HEIGHT / (2 * tanHalfFov) : (SPLASH_HEIGHT * aspect) / (2 * tanHalfFov * viewportAspect);

function SplashPlane({
  src,
  aspect,
  cameraGridRef,
  onReady,
  onGone,
}: {
  src: string;
  aspect: number;
  cameraGridRef: React.RefObject<CameraGridState>;
  onReady: () => void;
  /** Called once, when the plane leaves sight for good. */
  onGone?: () => void;
}) {
  const meshRef = React.useRef<THREE.Mesh>(null);
  const materialRef = React.useRef<THREE.MeshBasicMaterial>(null);
  const [texture, setTexture] = React.useState<THREE.Texture | null>(null);
  const { size, camera } = useThree();

  const displayScale = new THREE.Vector3(SPLASH_HEIGHT * aspect, SPLASH_HEIGHT, 1);

  // Compute the zOffset at which the plane fills the viewport (matching object-fit: cover)
  const fov = (camera as THREE.PerspectiveCamera).fov ?? 60;
  const tanHalfFov = Math.tan((fov * Math.PI) / 180 / 2);
  const viewportAspect = size.width / size.height;
  const startZOffset = splashDepth(aspect, viewportAspect, tanHalfFov);

  const initialAbsoluteZ = startZOffset + cameraGridRef.current.cumulativeScroll;
  const localState = React.useRef({
    opacity: 0,
    absoluteZOffset: initialAbsoluteZ,
    // The depth cycle it starts in. Leaving it means it has faded out past the
    // far end or passed behind the camera — where a MediaPlane wraps round.
    cycle: Math.floor(initialAbsoluteZ / tuning.depthFadeEnd),
    gone: false,
  });

  React.useEffect(() => {
    let cancelled = false;
    let loaded: THREE.Texture | null = null;
    new THREE.TextureLoader().load(src, (tex) => {
      if (cancelled) {
        tex.dispose();
        return;
      }
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      loaded = tex;
      setTexture(tex);
    });
    return () => {
      cancelled = true;
      loaded?.dispose();
    };
  }, [src]);

  React.useEffect(() => {
    const material = materialRef.current;
    const mesh = meshRef.current;
    if (!material || !texture) return;
    material.map = texture;
    material.needsUpdate = true;
    localState.current.opacity = 1;
    material.opacity = 1;
    if (mesh) mesh.visible = true;
    onReady();
  }, [texture, onReady]);

  useFrame(() => {
    const mesh = meshRef.current;
    const material = materialRef.current;
    if (!mesh || !material || !texture) return;

    const state = localState.current;
    if (state.gone) return;
    const { scrollDelta } = cameraGridRef.current;
    state.absoluteZOffset += scrollDelta;

    const { depthFadeEnd, depthFadeStart } = tuning;

    // The splash is seen once. A MediaPlane wraps round its depth cycle and
    // comes back; the moment this one would — scrolled out past the far fade,
    // or back behind the camera — it retires instead, and the parent unmounts it.
    if (Math.floor(state.absoluteZOffset / depthFadeEnd) !== state.cycle) {
      state.gone = true;
      state.opacity = 0;
      material.opacity = 0;
      mesh.visible = false;
      onGone?.();
      return;
    }
    // The splash starts at cover size, which may sit inside the global near-fade
    // band — clamp the fade-in end below startZOffset so it spawns fully opaque.
    const depthFadeNear = Math.min(tuning.depthFadeNear, startZOffset * 0.8);
    const zOffset = ((state.absoluteZOffset % depthFadeEnd) + depthFadeEnd) % depthFadeEnd;
    mesh.position.z = INITIAL_CAMERA_Z - zOffset;

    const depthFade =
      zOffset <= depthFadeNear
        ? zOffset / depthFadeNear
        : zOffset <= depthFadeStart
          ? 1
          : Math.max(0, 1 - (zOffset - depthFadeStart) / Math.max(depthFadeEnd - depthFadeStart, 0.0001));

    // The splash frame dims with everything else during a project transition —
    // it isn't a MediaPlane, so it doesn't go through the dim system.
    const target = isCanvasDimmed() ? 0 : depthFade * depthFade;
    state.opacity = target < INVIS_THRESHOLD && state.opacity < INVIS_THRESHOLD ? 0 : lerp(state.opacity, target, 0.1);

    material.opacity = state.opacity;
    mesh.visible = state.opacity > INVIS_THRESHOLD;

    // Shrinks away and grows back with the gallery's images (view-shrink.ts).
    const viewScale = galleryScale("splash", zOffset);
    mesh.scale.set(displayScale.x * viewScale, displayScale.y * viewScale, 1);
  });

  return (
    <mesh
      ref={meshRef}
      position={[0, 0, INITIAL_CAMERA_Z - startZOffset]}
      scale={displayScale}
      visible={false}
      geometry={PLANE_GEOMETRY}
    >
      <meshBasicMaterial ref={materialRef} transparent opacity={0} side={THREE.DoubleSide} depthTest={false} />
    </mesh>
  );
}

/** Keeps horizontal world coverage from collapsing on narrow/portrait viewports.
 *  At aspect ≥ 1 the vertical FOV is the configured base; below 1 it widens so the
 *  horizontal FOV matches a square viewport's (capped at 95° to limit distortion).
 *  Without this, a tall window can fit less than one lattice lane of images in x,
 *  which renders the scatter as a single vertical column. */
function AdaptiveFov({ baseFov }: { baseFov: number }) {
  const { camera, size } = useThree();

  React.useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera;
    const aspect = size.width / size.height;
    const baseTan = Math.tan((baseFov * Math.PI) / 360);
    const fov = aspect >= 1 ? baseFov : Math.min(95, (360 / Math.PI) * Math.atan(baseTan / aspect));
    if (cam.fov !== fov) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
  }, [camera, size, baseFov]);

  return null;
}

/**
 * Watches whether this computer keeps up at full sharpness: the frames' usual
 * length, half a second at a time. Twice in a row over KEEPS_UP_MS (it can't
 * hold 50 frames a second), and it says so; a dropped frame here and there
 * doesn't count. A browser that shows only 30 to save the battery does.
 */
const KEEPS_UP_MS = 22;
function KeepsUp({ onSlow }: { onSlow: () => void }) {
  const watch = React.useRef({ last: 0, times: [] as number[], late: 0, told: false });
  useFrame(() => {
    const w = watch.current;
    const now = performance.now();
    const time = now - w.last;
    w.last = now;
    // Not after a pause (a project was open, the tab was hidden).
    if (time > 250) {
      w.times = [];
      return;
    }
    w.times.push(time);
    if (w.times.reduce((sum, t) => sum + t, 0) < 500) return;
    const usual = w.times.sort((a, b) => a - b)[w.times.length >> 1];
    w.times = [];
    w.late = usual > KEEPS_UP_MS ? w.late + 1 : 0;
    if (w.late < 2 || w.told) return;
    w.told = true;
    onSlow();
  });
  return null;
}

function ChunkLabel({ cx, cy }: { cx: number; cy: number }) {
  const texture = React.useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = "rgba(0,100,255,0.75)";
    ctx.roundRect(4, 4, 248, 56, 8);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 28px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(`${cx},${cy}`, 128, 32);
    return new THREE.CanvasTexture(canvas);
  }, [cx, cy]);

  React.useEffect(
    () => () => {
      texture?.dispose();
    },
    [texture]
  );

  if (!texture) return null;

  const lx = cx * CHUNK_SIZE + CHUNK_SIZE / 2;
  const ly = cy * CHUNK_SIZE + CHUNK_SIZE / 2;
  const lz = INITIAL_CAMERA_Z - 150;

  return (
    <group>
      <sprite position={[lx, ly, lz]} scale={[24, 6, 1]}>
        <spriteMaterial map={texture} transparent depthTest={false} />
      </sprite>
      <mesh position={[lx, ly, lz]}>
        <planeGeometry args={[CHUNK_SIZE, CHUNK_SIZE]} />
        <meshBasicMaterial color="#0055ff" wireframe transparent opacity={0.15} depthTest={false} />
      </mesh>
    </group>
  );
}

function Chunk({
  cx,
  cy,
  cz,
  media,
  cameraGridRef,
  registryRef,
  spacedRef,
  onMediaClick,
  showLabel,
}: {
  cx: number;
  cy: number;
  cz: number;
  media: MediaItem[];
  cameraGridRef: React.RefObject<CameraGridState>;
  registryRef: React.RefObject<PlaneRegistry>;
  spacedRef: React.RefObject<Map<string, Spaced>>;
  onMediaClick?: (item: MediaItem, rect: { x: number; y: number; width: number; height: number }) => void;
  showLabel?: boolean;
}) {
  const [planes, setPlanes] = React.useState<PlaneData[] | null>(null);

  React.useEffect(() => {
    let canceled = false;
    const run = () => !canceled && setPlanes(generateChunkPlanesCached(cx, cy, cz));

    if (typeof requestIdleCallback !== "undefined") {
      const id = requestIdleCallback(run, { timeout: 100 });
      return () => {
        canceled = true;
        cancelIdleCallback(id);
      };
    }

    const id = setTimeout(run, 0);
    return () => {
      canceled = true;
      clearTimeout(id);
    };
  }, [cx, cy, cz]);

  if (!planes) return null;

  return (
    <group>
      {planes.map((plane) => (
        <MediaPlane
          key={plane.id}
          position={plane.position}
          scale={plane.scale}
          mediaPool={media}
          mediaIndex={plane.mediaIndex}
          depthPhase={plane.depthPhase}
          chunkIndex={plane.chunkIndex}
          chunkCx={cx}
          chunkCy={cy}
          chunkCz={cz}
          cameraGridRef={cameraGridRef}
          registryRef={registryRef}
          spacedRef={spacedRef}
          onMediaClick={onMediaClick}
          showLabel={showLabel}
        />
      ))}
      {showLabel && <ChunkLabel cx={cx} cy={cy} />}
    </group>
  );
}

/**
 * How visible an image must be for the cursor to offer it. It was 0.15 ("faint
 * ones far off read as empty space"); lowered on 3 Nov so the faint ones can be
 * hovered and brought forward, which the owner couldn't do with one in the middle.
 * Since 24 Dec it's what a click needs (CLICK_MIN_STRENGTH), the fog counted in:
 * by opacity alone, one empty spot in fifteen showed a hand for an image nobody
 * could see. This one is `?feel=start`'s.
 */
const HOVER_MIN_OPACITY = 0.05;
/**
 * The image under the pointer gains opacity (the owner, 2 Nov): it goes this
 * share of the way from where its depth puts it to fully opaque, easing there
 * as every plane's opacity does. Full (1) since 3 Nov: at 0.6 a faint one in
 * the middle barely changed, and the owner wants to at least see the image.
 */
const HOVER_GAIN = 1;
/** The image the pointer is over, as the click would pick it; null when none. Set each frame by SceneController. */
let hoveredImage: THREE.Object3D | null = null;
const hoverRay = new THREE.Raycaster();
const hoverPoint = new THREE.Vector2();

/**
 * The image you'd see and could click under this point (normalised device
 * coordinates), or null. Picked as a click is: the nearest one, unless another
 * under the pointer is clearly more visible (depthTest is off, so the most
 * visible reads as the top one).
 */
function imageUnder(scene: THREE.Scene, camera: THREE.Camera, ndc: { x: number; y: number }): THREE.Object3D | null {
  hoverPoint.set(ndc.x, ndc.y);
  hoverRay.setFromCamera(hoverPoint, camera);
  const hits = hoverRay
    .intersectObjects(scene.children, true)
    .filter(({ object }) => object.userData.clickable && object.visible)
    .map(({ object }) => ({
      object,
      o: AS_BEFORE ? ((object as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity : strengthOf(object, camera),
    }))
    .filter(({ o }) => (AS_BEFORE ? o > HOVER_MIN_OPACITY : o >= CLICK_MIN_STRENGTH));
  if (!hits.length) return null;
  const most = Math.max(...hits.map(({ o }) => o));
  return hits.find(({ o }) => o >= most - 0.05)?.object ?? null;
}

type Vec3 = { x: number; y: number; z: number };

/** How far the touch glide has gone at `u` of its length (0 to 1), as a share
 *  of its starting speed × its length. Its speed falls from full to nothing
 *  along a smoothstep, which starts and ends without a jolt (no sudden
 *  slowing as the fingers lift, no sudden stop), and covers half. */
const glideShare = (u: number) => u - u ** 3 + u ** 4 / 2;
/** The same for a pan's speed above TOUCH_PAN_CALM as the fingers
 *  lift: it starts falling at once and settles gently (a cubic ease-out),
 *  covering a quarter, so the pan calms within TOUCH_GLIDE_SHED_MS. */
const shedShare = (u: number) => (1 - (1 - u) ** 4) / 4;

type ControllerState = {
  /** The pointer is over the canvas itself (not the frame, a page or a panel). */
  pointerOnCanvas: boolean;
  velocity: { x: number; y: number; z: number };
  targetVel: { x: number; y: number; z: number };
  basePos: { x: number; y: number; z: number };
  drift: { x: number; y: number };
  mouse: { x: number; y: number };
  lastMouse: { x: number; y: number };
  scrollAccum: number;
  /** The wheel's and the trackpad's speed through depth (wheel.ts). */
  wheel: WheelFlow;
  /** `?wheel=direct`: what the wheel moved that the gallery hasn't shown yet, in depth units. */
  wheelMove: number;
  isDragging: boolean;
  lastTouches: Touch[];
  lastTouchDist: number;
  /** Where the one finger on the screen came down, and what its swipe turned out to be. */
  touchStart: { x: number; y: number } | null;
  touchAxis: "depth" | "pan" | null;
  /** Fingers are on the screen, steering the gallery directly. */
  touchSteering: boolean;
  /** What the fingers moved since the last frame, in gallery units (x, y pan; z depth). */
  touchMove: Vec3;
  /** The speed through depth a caught glide still has, in units per millisecond (TOUCH_CATCH_MS). */
  touchCarry: number;
  /** Their recent moves, each with the time it took, for the glide's speed. */
  touchSamples: (Vec3 & { t: number; dt: number })[];
  lastTouchAt: number;
  /** The glide after the fingers lift: on each axis, the speed it starts at (gallery
   *  units per millisecond, at most TOUCH_DEPTH_MAX) and how long it takes to
   *  come to rest (0: no glide on that axis), the speed above that which falls away
   *  first (a fast pan's), and how far into it we are, in milliseconds; null when still. */
  glide: { v: Vec3; ms: Vec3; shed: Vec3; t: number } | null;
  /** The frame loop's time, in whole frames of the screen. */
  clock: FrameClock;
  /** How long the last frame took, in milliseconds, in whole frames of the screen. */
  frameMs: number;
  /** When it was drawn. */
  frameAt: number;
  lastChunkKey: string;
  lastChunkUpdate: number;
  pendingChunk: { cx: number; cy: number; cz: number } | null;
};

const createInitialState = (camZ: number): ControllerState => ({
  pointerOnCanvas: false,
  velocity: { x: 0, y: 0, z: 0 },
  targetVel: { x: 0, y: 0, z: 0 },
  basePos: { x: 0, y: 0, z: camZ },
  drift: { x: 0, y: 0 },
  mouse: { x: 0, y: 0 },
  lastMouse: { x: 0, y: 0 },
  scrollAccum: 0,
  wheel: wheelFlow(),
  wheelMove: 0,
  isDragging: false,
  lastTouches: [],
  lastTouchDist: 0,
  touchStart: null,
  touchAxis: null,
  touchSteering: false,
  touchMove: { x: 0, y: 0, z: 0 },
  touchCarry: 0,
  touchSamples: [],
  lastTouchAt: 0,
  glide: null,
  clock: frameClock(),
  frameMs: 16.7,
  frameAt: 0,
  lastChunkKey: "",
  lastChunkUpdate: 0,
  pendingChunk: null,
});

function SceneController({
  media,
  onMediaClick,
  debugElRef,
  tuningGenVersion,
  showGuides,
  splashSrc,
  splashAspect,
  onSplashReady,
  onSplashGone,
}: {
  media: MediaItem[];
  onMediaClick?: (item: MediaItem, rect: { x: number; y: number; width: number; height: number }) => void;
  debugElRef?: React.RefObject<HTMLDivElement | null>;
  tuningGenVersion?: number;
  showGuides?: boolean;
  splashSrc?: string;
  splashAspect?: number;
  onSplashReady?: () => void;
  onSplashGone?: () => void;
}) {
  const { camera, gl, scene, size } = useThree();
  const isTouchDevice = useIsTouchDevice();
  const [, getKeys] = useKeyboardControls<keyof KeyboardKeys>();

  // On a touch screen the phone's turn leans the camera (tilt.ts): straight
  // away where no permission is needed, after the first swipe on an iPhone.
  React.useEffect(() => {
    if (isTouchDevice) startTilt();
  }, [isTouchDevice]);

  const state = React.useRef<ControllerState>(createInitialState(INITIAL_CAMERA_Z));
  const cameraGridRef = React.useRef<CameraGridState>({
    cx: 0,
    cy: 0,
    cz: 0,
    camZ: INITIAL_CAMERA_Z,
    camX: 0,
    camY: 0,
    portrait: false,
    reach: BEFORE_REACH,
    scrollDelta: 0,
    moved: 0,
    down: true,
    frameMs: MOTION_FRAME_MS,
    rest: 0,
    pace: 0,
    cumulativeScroll: 0,
  });
  const planeRegistryRef = React.useRef<PlaneRegistry>(new Map());
  const spacedRef = React.useRef<Map<string, Spaced>>(new Map());
  /** When the images were last spaced out, until when to go on, where the camera was and how far it has moved since;
   *  and the most the window has shown since the gallery last moved (spacing.ts). */
  const spacingRef = React.useRef({ at: 0, until: 0, panX: 0, panY: 0, moved: 0, seesX: 0, seesY: 0 });
  /** The first flight's rehearsal: tries left, since when the gallery rests, frames left of the one going on. */
  const rehearsalRef = React.useRef({ tries: REHEARSE_TRIES, at: 0, frames: 0 });
  /** The haze: where the fog began as the page opened, how far it has shifted since, and to where. */
  const hazeRef = React.useRef({ near: 0, far: 0, now: 0, to: 0 });

  const [chunks, setChunks] = React.useState<ChunkData[]>([]);
  React.useEffect(() => setPool(media), [media]);

  // The composer's images (composer.ts), and those of them in place now.
  const [composer] = React.useState(() =>
    COMPOSED
      ? new Composer(
          media.map(({ width, height, project }) => ({ aspect: width && height ? width / height : 1, project })),
          rulesFor(KIND, false),
          Math.floor(Math.random() * 4294967296),
          (picture) => isLoaded(media[picture]),
          KIND,
          (picture) => isLoaded(media[picture]),
          AT_ONCE,
          COME
        )
      : null
  );
  /** The splash's image is still to come; without a splash it counts as landed. */
  const splashRef = React.useRef<"waits" | "landed">(document.documentElement.classList.contains("splash") ? "waits" : "landed");
  const [placed, setPlaced] = React.useState<Run[]>([]);
  const placedRef = React.useRef({ ids: "", at: 0 });

  React.useEffect(() => {
    const canvas = gl.domElement;
    const s = state.current;
    canvas.style.cursor = "grab";

    const setCursor = (cursor: string) => {
      canvas.style.cursor = cursor;
    };

    const onMouseDown = (e: MouseEvent) => {
      s.isDragging = true;
      s.lastMouse = { x: e.clientX, y: e.clientY };
      setCursor("grabbing");
    };

    const onMouseUp = () => {
      s.isDragging = false;
      setCursor("grab");
    };

    const onMouseLeave = (e: MouseEvent) => {
      // Only leaving the window re-centres the parallax. The project page
      // opening under a still cursor also "leaves" the canvas; resetting then
      // made a close land untilted and slide on the first move after it.
      if (!e.relatedTarget) s.mouse = { x: 0, y: 0 };
      s.pointerOnCanvas = false;
      s.isDragging = false;
      setCursor("grab");
    };

    const onMouseMove = (e: MouseEvent) => {
      s.pointerOnCanvas = e.target === canvas;
      s.mouse = {
        x: (e.clientX / window.innerWidth) * 2 - 1,
        y: -(e.clientY / window.innerHeight) * 2 + 1,
      };

      if (s.isDragging) {
        s.targetVel.x -= (e.clientX - s.lastMouse.x) * 0.025;
        s.targetVel.y += (e.clientY - s.lastMouse.y) * 0.025;
        s.lastMouse = { x: e.clientX, y: e.clientY };
      }
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (WHEEL_DIRECT) s.wheelMove += e.deltaY * WHEEL_DEPTH_PER_PX;
      else if (AS_BEFORE) s.scrollAccum += e.deltaY * 0.012;
      else {
        // When the fingers moved, not when this ran; unless the browser keeps
        // another clock for its events (or this one waited behind a stall).
        const now = performance.now();
        s.wheel.add(e.deltaY, Math.abs(now - e.timeStamp) < 250 ? e.timeStamp : now);
      }
    };

    // Touch (constants.ts): one finger swipes through depth (up and down) or
    // pans (sideways), decided once it has moved a little; two fingers pan
    // and pinch. Whenever the number of fingers changes, the gesture starts
    // over from where they are, so lifting one finger of two doesn't jump.
    const restartTouch = (touches: Touch[]) => {
      s.lastTouches = touches;
      s.lastTouchDist = getTouchDistance(touches);
      s.touchStart = touches.length === 1 ? { x: touches[0].clientX, y: touches[0].clientY } : null;
      s.touchAxis = null;
      s.touchSamples = [];
      s.lastTouchAt = performance.now();
    };

    // A finger movement, in gallery units: the next frame moves the gallery by
    // exactly this (see the frame loop), and it's kept for the glide's speed.
    const steer = (x: number, y: number, z: number) => {
      const t = performance.now();
      s.touchMove.x += x;
      s.touchMove.y += y;
      s.touchMove.z += z;
      // A move's time is capped at two frames, so a finger that rested before
      // moving doesn't read as a slow one.
      s.touchSamples.push({ x, y, z, t, dt: clamp(t - s.lastTouchAt, 1, 34) });
      if (s.touchSamples.length > 16) s.touchSamples.shift();
      s.lastTouchAt = t;
    };

    // The glide when the last finger lifts: one curve that starts at the speed
    // the gallery has (through depth never above TOUCH_DEPTH_MAX) and
    // eases to rest (glideShare), going about as far as the swipe asks: what
    // the fingers moved that the gallery hasn't shown yet, plus their speed's
    // reach (none if they had stopped), in TOUCH_GLIDE_MIN_MS to _MAX_MS.
    // Until 7 Nov the first part was paid out at full speed and the glide only
    // came in after it, so the gallery braked in a few frames and then crept:
    // "move nicely before coming in to a full stop with some drag" (the owner).
    // Sideways the fingers can be far above that top speed: the part above it
    // falls away first (shedShare, TOUCH_GLIDE_SHED_MS), at once but smoothly.
    // Cutting the glide to it outright (until 7 Nov) braked a fast pan to a
    // third of its speed as the finger lifted; carrying it on whole (7 Nov)
    // flew off.
    const releaseGlide = (): ControllerState["glide"] => {
      const now = performance.now();
      const recent = s.touchSamples.filter((p) => now - p.t <= TOUCH_FLING_WINDOW_MS);
      const last = recent[recent.length - 1];
      const moving = !!last && now - last.t <= TOUCH_FLING_STALE_MS;
      const time = recent.reduce((sum, p) => sum + p.dt, 0);
      const glide = { v: { x: 0, y: 0, z: 0 }, ms: { x: 0, y: 0, z: 0 }, shed: { x: 0, y: 0, z: 0 }, t: 0 };
      for (const axis of ["x", "y", "z"] as const) {
        const moved = s.velocity[axis] / s.frameMs;
        // Still on this axis: what the fingers moved reaches it the usual way.
        if (Math.abs(moved) < 0.0001) continue;
        const depth = axis === "z";
        const most = depth ? TOUCH_DEPTH_MAX : TOUCH_PAN_CALM;
        const speed = clamp(moved, -most, most);
        glide.shed[axis] = moved - speed;
        const fingers = moving ? recent.reduce((sum, p) => sum + p[axis], 0) / time : 0;
        const reach = depth ? TOUCH_GLIDE_REACH_MS : TOUCH_PAN_REACH_MS;
        const ask = s.touchMove[axis] + fingers * reach;
        glide.v[axis] = speed;
        // The curve covers half its starting speed × its length. Asked the
        // other way (the fingers turned back as they lifted), it just settles.
        glide.ms[axis] =
          speed * ask > 0
            ? clamp((2 * ask) / speed, TOUCH_GLIDE_MIN_MS, depth ? TOUCH_GLIDE_MAX_MS : TOUCH_PAN_MAX_MS)
            : TOUCH_GLIDE_MIN_MS;
        s.touchMove[axis] = 0;
      }
      return glide.ms.x || glide.ms.y || glide.ms.z ? glide : null;
    };

    // No preventDefault here: cancelling the start of a touch also cancels the
    // click a tap turns into, and the click is what opens an image (R3F's
    // onClick). The canvas's touch-action: none already keeps the browser
    // from scrolling or zooming the page.
    const onTouchStart = (e: TouchEvent) => {
      restartTouch(Array.from(e.touches) as Touch[]);
      // A touch catches the gallery mid-glide, as it catches an iPhone list.
      caughtGlide =
        !AS_BEFORE && s.glide !== null && Math.hypot(s.velocity.x, s.velocity.y, s.velocity.z) > REST_SPEED * s.frameMs;
      if (!AS_BEFORE && s.glide) s.touchCarry = s.velocity.z / s.frameMs;
      s.touchSteering = true;
      s.glide = null;
      setCursor("grabbing");
    };

    const onTouchMove = (e: TouchEvent) => {
      e.preventDefault();
      const touches = Array.from(e.touches) as Touch[];
      if (touches.length !== s.lastTouches.length) {
        restartTouch(touches);
        return;
      }

      if (touches.length === 1) {
        const [touch] = touches;
        const [last] = s.lastTouches;
        const start = s.touchStart;
        if (!s.touchAxis && start) {
          const dx = touch.clientX - start.x;
          const dy = touch.clientY - start.y;
          if (Math.max(Math.abs(dx), Math.abs(dy)) >= TOUCH_AXIS_LOCK_PX)
            s.touchAxis = Math.abs(dy) > Math.abs(dx) ? "depth" : "pan";
        }
        // Up is a scroll down, as on a trackpad: the same way through depth as the wheel.
        if (s.touchAxis === "depth") steer(0, 0, -(touch.clientY - last.clientY) * TOUCH_DEPTH_PER_PX);
        if (s.touchAxis === "pan")
          steer(-(touch.clientX - last.clientX) * TOUCH_PAN_PER_PX, (touch.clientY - last.clientY) * TOUCH_PAN_PER_PX, 0);
      } else if (touches.length === 2) {
        // The two fingers' midpoint pans; the distance between them is depth.
        const mid = (t: Touch[]) => ({ x: (t[0].clientX + t[1].clientX) / 2, y: (t[0].clientY + t[1].clientY) / 2 });
        const now = mid(touches);
        const before = mid(s.lastTouches);
        const dist = getTouchDistance(touches);
        steer(
          -(now.x - before.x) * TOUCH_PAN_PER_PX,
          (now.y - before.y) * TOUCH_PAN_PER_PX,
          s.lastTouchDist > 0 ? (s.lastTouchDist - dist) * TOUCH_PINCH_PER_PX : 0
        );
        s.lastTouchDist = dist;
      }

      s.lastTouches = touches;
    };

    const onTouchEnd = (e: TouchEvent) => {
      const touches = Array.from(e.touches) as Touch[];
      if (touches.length === 0) {
        s.glide = releaseGlide();
        s.touchCarry = 0;
        s.touchSteering = false;
        // An iPhone asks once for the phone's motion (tilt.ts), at the end of
        // the first swipe: the prompt needs a touch, and a tap opens a project.
        if (s.touchAxis) askTilt();
      }
      restartTouch(touches);
      setCursor("grab");
    };

    // The system took the touch (a notification pulled down, a call): stop, no glide.
    const onTouchCancel = () => {
      s.touchSteering = false;
      s.glide = null;
      s.touchMove = { x: 0, y: 0, z: 0 };
      s.touchCarry = 0;
      restartTouch([]);
      setCursor("grab");
    };

    canvas.addEventListener("mousedown", onMouseDown);
    window.addEventListener("mouseup", onMouseUp);
    window.addEventListener("mousemove", onMouseMove);
    canvas.addEventListener("mouseleave", onMouseLeave);
    canvas.addEventListener("wheel", onWheel, { passive: false });
    canvas.addEventListener("touchstart", onTouchStart, { passive: false });
    canvas.addEventListener("touchmove", onTouchMove, { passive: false });
    canvas.addEventListener("touchend", onTouchEnd, { passive: false });
    canvas.addEventListener("touchcancel", onTouchCancel);

    return () => {
      canvas.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("mouseup", onMouseUp);
      window.removeEventListener("mousemove", onMouseMove);
      canvas.removeEventListener("mouseleave", onMouseLeave);
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("touchstart", onTouchStart);
      canvas.removeEventListener("touchmove", onTouchMove);
      canvas.removeEventListener("touchend", onTouchEnd);
      canvas.removeEventListener("touchcancel", onTouchCancel);
    };
  }, [gl]);

  useFrame((frame) => {
    const s = state.current;
    const now = performance.now();
    // Time since the last frame, in whole frames of the screen (src/frame-clock.ts),
    // from the frame's own time: read here, performance.now() wanders with
    // whatever ran first in the frame, and the gallery stepped unevenly with it.
    const frameTime = document.timeline?.currentTime;
    const dt = s.clock.next(typeof frameTime === "number" ? frameTime : now);
    s.frameMs = dt;
    // Back from another tab: a swipe or a pan it left in the middle of is over,
    // or the gallery would run on by itself (touch glides on its own path, below).
    if (!AS_BEFORE && now - s.frameAt > AWAY_MS) {
      s.velocity = { x: 0, y: 0, z: 0 };
      s.targetVel = { x: 0, y: 0, z: 0 };
      s.wheel.stop();
    }
    s.frameAt = now;
    // The wheel's, drag's and keys' motion is per frame of MOTION_FRAME_MS: this frame is k of them.
    const k = dt / MOTION_FRAME_MS;
    const frozen = isCanvasFrozen();
    // Which video previews play, from what the planes asked for last frame.
    decidePreviews(now);
    // Images that have arrived go to the GPU a few per frame (texture-manager.ts),
    // but not as one sets off home, until the rest of the gallery comes back:
    // those that came in behind the project all went up then, a dropped frame
    // each on a phone in the flight's fastest part. (Not for the whole flight:
    // the gallery came back with gaps. Nor on the way in: they piled up, and an
    // image closed on had to wait for them, up to 0.7s, before it set off.)
    if (!isHeroLeaving())
      uploadTextures(
        gl,
        frozen || s.touchSteering || !!s.glide || Math.abs(s.velocity.x) + Math.abs(s.velocity.y) + Math.abs(s.velocity.z) > 0.02
      );

    // The cursor says what a click does: the pointing hand over an image you
    // could open, the grab hand (pan) anywhere else, grabbing while dragging.
    // Checked every frame, not on mouse moves, because the gallery glides
    // under a still cursor.
    if (!s.isDragging) {
      hoveredImage = s.pointerOnCanvas && !frozen && galleryShown() ? imageUnder(scene, camera, s.mouse) : null;
      const want = hoveredImage ? "pointer" : "grab";
      if (gl.domElement.style.cursor !== want) gl.domElement.style.cursor = want;
    } else {
      hoveredImage = null;
    }

    const zoomFactor = clamp(s.basePos.z / 50, 0.3, 2.0);
    const driftAmount = PARALLAX_AMOUNT * zoomFactor;
    // What the camera leans toward: the cursor on a laptop, the phone's own
    // turn on a touch screen (tilt.ts; nothing until it's allowed or moved).
    const lean = isTouchDevice ? readTilt() : s.mouse;

    if (frozen) {
      // Kill all motion the moment a transition starts — the hero plane's
      // start rect must stay valid, and a static scene reads calmer under it.
      s.targetVel.x = 0;
      s.targetVel.y = 0;
      s.targetVel.z = 0;
      s.velocity.x = 0;
      s.velocity.y = 0;
      s.velocity.z = 0;
      s.scrollAccum = 0;
      s.wheel.stop();
      s.wheelMove = 0;
      s.touchMove = { x: 0, y: 0, z: 0 };
      s.touchCarry = 0;
      s.glide = null;

      const goal = getCameraGoal();
      if (goal) {
        // Captured lazily: the goal is set from a plane's frame callback, which
        // may land mid-frame relative to this one.
        if (!goal.from) {
          goal.from = { x: s.basePos.x, y: s.basePos.y, driftX: s.drift.x, driftY: s.drift.y };
        }
        const gp = Math.min(1, (now - goal.start) / goal.durationMs);
        const ge = flightEase(gp);
        // Land already tilted: the parallax arrives at what the cursor asks for
        // (on exit it's usually up on the ×, the biggest tilt there is), and the
        // base makes up the difference so the camera still ends on the spot.
        // Unwinding the tilt to land centred left it to catch up after the
        // landing, sliding the gallery and the image off-centre.
        const tiltX = lean.x * driftAmount;
        const tiltY = lean.y * driftAmount;
        const camX = lerp(goal.from.x + goal.from.driftX, goal.x, ge);
        const camY = lerp(goal.from.y + goal.from.driftY, goal.y, ge);
        s.drift.x = lerp(goal.from.driftX, tiltX, ge);
        s.drift.y = lerp(goal.from.driftY, tiltY, ge);
        s.basePos.x = camX - s.drift.x;
        s.basePos.y = camY - s.drift.y;
      }
    } else {
      const { left, right, up, down } = getKeys();
      if (left) s.targetVel.x -= KEYBOARD_SPEED * k;
      if (right) s.targetVel.x += KEYBOARD_SPEED * k;
      if (down) s.targetVel.y -= KEYBOARD_SPEED * k;
      if (up) s.targetVel.y += KEYBOARD_SPEED * k;

      if (WHEEL_DIRECT) {
        // On trial (WHEEL_DEPTH_PER_PX): the wheel's moves reach the gallery
        // over a couple of frames and build up no speed of their own, so it
        // stops when the trackpad does. Above the top speed the rest is dropped.
        const share = 1 - Math.exp(-dt / WHEEL_SMOOTH_MS);
        const most = (MAX_VELOCITY * k) / share;
        s.wheelMove = clamp(s.wheelMove, -most, most);
        const take = s.wheelMove * share;
        s.wheelMove -= take;
        s.velocity.z = take / k;
        s.targetVel.z = s.velocity.z;
      } else if (AS_BEFORE) {
        // Z velocity driven by scroll — applied to image depth offsets, NOT camera Z.
        // The wheel's input reaches it over a few frames (×0.8 a frame): this
        // frame passes on what its length takes of it.
        const keep = 0.8 ** k;
        s.targetVel.z += (s.scrollAccum * (1 - keep)) / 0.2;
        s.scrollAccum *= keep;
      }
    }

    const isZooming = Math.abs(s.velocity.z) > 0.05;
    const driftLerp = 1 - (isZooming ? 0.8 : 0.88) ** k;

    if (s.isDragging || frozen) {
      // Freeze drift during drag and while a transition holds the canvas
    } else {
      s.drift.x = lerp(s.drift.x, lean.x * driftAmount, driftLerp);
      s.drift.y = lerp(s.drift.y, lean.y * driftAmount, driftLerp);
    }

    s.targetVel.x = clamp(s.targetVel.x, -MAX_VELOCITY, MAX_VELOCITY);
    s.targetVel.y = clamp(s.targetVel.y, -MAX_VELOCITY, MAX_VELOCITY);
    s.targetVel.z = clamp(s.targetVel.z, -MAX_VELOCITY, MAX_VELOCITY);

    const velocityLerp = 1 - (1 - VELOCITY_LERP) ** k;
    s.velocity.x = lerp(s.velocity.x, s.targetVel.x, velocityLerp);
    s.velocity.y = lerp(s.velocity.y, s.targetVel.y, velocityLerp);
    s.velocity.z = lerp(s.velocity.z, s.targetVel.z, velocityLerp);
    // Through depth the wheel sets the speed itself (wheel.ts). Applied to the
    // images' depth, not to the camera's.
    if (!AS_BEFORE && !WHEEL_DIRECT) s.velocity.z = frozen ? 0 : s.wheel.step(dt, now) * MOTION_FRAME_MS;
    // How far this frame moves, in velocities (the wheel's are per MOTION_FRAME_MS);
    // touch below sets the frame's move itself.
    let moves = k;

    // Touch steers directly (constants.ts): the fingers' moves reach the
    // gallery over a couple of frames (TOUCH_SMOOTH_MS, so uneven touch events
    // don't jerk it), and once they lift it glides on from the speed it has,
    // easing to rest (releaseGlide). None of the wheel's lag above applies.
    // Through depth it never goes faster than TOUCH_DEPTH_MAX; what a
    // fast swipe asks for beyond that arrives over the next frames.
    const m = s.touchMove;
    if (!frozen && (s.touchSteering || s.glide || Math.abs(m.x) + Math.abs(m.y) + Math.abs(m.z) > 0.001)) {
      const share = 1 - Math.exp(-dt / TOUCH_SMOOTH_MS);
      const capZ = TOUCH_DEPTH_MAX * dt;
      const take = { x: m.x * share, y: m.y * share, z: clamp(m.z * share, -capZ, capZ) };
      m.x -= take.x;
      m.y -= take.y;
      m.z -= take.z;
      s.velocity.x = take.x;
      s.velocity.y = take.y;
      s.velocity.z = take.z;
      if (s.touchCarry) {
        // Turned back, the finger has it at once.
        const left = take.z * s.touchCarry < 0 ? 0 : s.touchCarry * Math.exp(-dt / TOUCH_CATCH_MS);
        if (left) s.velocity.z = clamp(take.z + (s.touchCarry - left) * TOUCH_CATCH_MS, -capZ, capZ);
        s.touchCarry = Math.abs(left) < 0.002 ? 0 : left;
      }
      const glide = s.glide;
      if (glide && !s.touchSteering) {
        // Exactly the distance the curve covers in this frame, however long the frame was.
        const from = glide.t;
        glide.t += dt;
        for (const axis of ["x", "y", "z"] as const) {
          const ms = glide.ms[axis];
          if (ms > 0)
            s.velocity[axis] += glide.v[axis] * ms * (glideShare(Math.min(1, glide.t / ms)) - glideShare(Math.min(1, from / ms)));
          const shed = TOUCH_GLIDE_SHED_MS;
          if (glide.shed[axis])
            s.velocity[axis] +=
              glide.shed[axis] * shed * (shedShare(Math.min(1, glide.t / shed)) - shedShare(Math.min(1, from / shed)));
        }
        s.velocity.z = clamp(s.velocity.z, -capZ, capZ);
        const shedding = glide.shed.x || glide.shed.y || glide.shed.z ? TOUCH_GLIDE_SHED_MS : 0;
        if (glide.t >= Math.max(glide.ms.x, glide.ms.y, glide.ms.z, shedding)) s.glide = null;
      }
      s.targetVel.x = 0;
      s.targetVel.y = 0;
      s.targetVel.z = 0;
      s.scrollAccum = 0;
      s.wheel.stop();
      moves = 1;
    }

    s.basePos.x += s.velocity.x * moves;
    s.basePos.y += s.velocity.y * moves;
    // s.basePos.z intentionally not updated — camera Z is fixed at INITIAL_CAMERA_Z

    const decay = VELOCITY_DECAY ** k;
    s.targetVel.x *= decay;
    s.targetVel.y *= decay;
    s.targetVel.z *= decay;

    // Camera moves only in XY; Z is fixed so all images stay in the same depth reference frame
    camera.position.set(s.basePos.x + s.drift.x, s.basePos.y + s.drift.y, INITIAL_CAMERA_Z);

    const cx = Math.floor(s.basePos.x / CHUNK_SIZE);
    const cy = Math.floor(s.basePos.y / CHUNK_SIZE);
    const cz = Math.floor(INITIAL_CAMERA_Z / CHUNK_SIZE);

    const depthStep = s.velocity.z * moves;
    const was = cameraGridRef.current;
    const wide = reachOf((camera as THREE.PerspectiveCamera).fov, frame.size);
    const reach = wide.x === was.reach.x && wide.y === was.reach.y ? was.reach : wide;
    const newCumScroll = was.cumulativeScroll + depthStep;
    const moved = Math.abs(depthStep) + Math.hypot(s.velocity.x, s.velocity.y) * moves;
    cameraGridRef.current = {
      cx,
      cy,
      cz,
      camZ: INITIAL_CAMERA_Z,
      camX: s.basePos.x,
      camY: s.basePos.y,
      // Read every frame, so turning a phone or resizing the window switches the split at once.
      portrait: frame.size.height > frame.size.width,
      reach,
      scrollDelta: depthStep,
      moved,
      down: Math.abs(depthStep) > 0.0001 ? depthStep > 0 : was.down,
      frameMs: dt,
      rest:
        Math.abs(depthStep) > REST_SPEED * dt
          ? was.rest * Math.exp(-dt / REST_LEAVE_MS)
          : 1 - (1 - was.rest) * Math.exp(-dt / REST_SETTLE_MS),
      pace: was.pace + (Math.abs(depthStep) / dt - was.pace) * (1 - Math.exp(-dt / PACE_EASE_MS)),
      cumulativeScroll: newCumScroll,
    };

    // The composer's images move, those now in view stay for good, and what comes next is composed.
    if (composer) {
      const halfY = Math.tan(((camera as THREE.PerspectiveCamera).fov * Math.PI) / 360);
      const eye: Eye = { x: s.basePos.x, y: s.basePos.y, halfX: (halfY * frame.size.width) / frame.size.height, halfY };
      composer.setRules(rulesFor(KIND, halfY > eye.halfX));
      // The splash's image takes its place in the middle, and nothing is composed in its way (come.ts).
      if (COME && splashRef.current !== "landed") {
        const aspect = splashAspect ?? 16 / 9;
        if (splashRef.current === "waits" || splashSrc)
          composer.splashes(splashDepth(aspect, eye.halfX / halfY, halfY), SPLASH_HEIGHT, SPLASH_HEIGHT * aspect);
        if (splashSrc) splashRef.current = "landed";
        else if (previewsMayPlay()) {
          composer.splashes(null);
          splashRef.current = "landed";
        }
      }
      composer.move(depthStep, eye);
      if (!frozen) {
        const { rest, pace } = cameraGridRef.current;
        const sideways = Math.hypot(s.velocity.x, s.velocity.y) > 0.01;
        const hovered = (hoveredImage?.userData.run as Run | undefined) ?? null;
        composer.look({ ...eye, x: camera.position.x, y: camera.position.y }, now, rest > 0.1, hovered, sideways && pace < PANS_BELOW);
        const going = {
          scroll: cameraGridRef.current.down ? (1 as const) : (-1 as const),
          x: sideways ? s.velocity.x : 0,
          y: sideways ? s.velocity.y : 0,
          // Where it comes to rest if it's let go now.
          to: sideways ? { x: s.basePos.x + s.velocity.x * GLIDES_ON, y: s.basePos.y + s.velocity.y * GLIDES_ON } : undefined,
          still: Math.abs(depthStep) < 0.001,
          pace,
        };
        // By the frame's length, 1.5ms of a 120Hz one: with slow frames it fell behind, and the middle was empty.
        composer.compose(eye, going, Math.min(6, 0.18 * dt));
      }
      const shown = placedRef.current;
      if (now - shown.at > PLACE_EVERY_MS) {
        shown.at = now;
        const next = composer.mounted(eye);
        const ids = next.map((run) => run.key).join();
        if (ids !== shown.ids) {
          shown.ids = ids;
          setPlaced(next);
        }
      }
    }

    // The images nobody can see are moved so the next ones come one after another (spacing.ts).
    const spacing = spacingRef.current;
    spacing.moved += moved;
    if (!spacing.until) spacing.until = now + 3 * SPACE_AFTER_MS;
    const moving = Math.abs(s.velocity.x) + Math.abs(s.velocity.y) + Math.abs(s.velocity.z) > 0.01;
    if (moving || reach !== was.reach) spacing.until = Math.max(spacing.until, now + SPACE_AFTER_MS);
    const halfY = Math.tan(((camera as THREE.PerspectiveCamera).fov * Math.PI) / 360);
    const halfX = (halfY * frame.size.width) / frame.size.height;
    // Narrowed while the gallery rests: what the window showed stays put, for when it's widened again.
    spacing.seesX = moving ? halfX : Math.max(spacing.seesX, halfX);
    spacing.seesY = moving ? halfY : Math.max(spacing.seesY, halfY);
    const rehearsal = rehearsalRef.current;
    // The last one too: by then there are no tries left.
    if ((rehearsal.tries || isRehearsing()) && !frozen) {
      if (moving || !rehearsal.at || (isRehearsing() && --rehearsal.frames <= 0)) {
        endRehearsal();
        rehearsal.at = now;
        rehearsal.frames = 0;
      } else if (!isRehearsing() && rehearsal.frames) rehearsal.tries = 0;
      else if (!isRehearsing() && now - rehearsal.at > REHEARSE_AFTER_MS) {
        // One nobody can see; another each time, as its picture may not be in.
        const unseen = [...planeRegistryRef.current].filter(([, plane]) => plane.o === 0).map(([key]) => key);
        const key = unseen[(rehearsal.tries * 7) % Math.max(1, unseen.length)];
        rehearsal.tries--;
        rehearsal.at = now;
        if (key) {
          rehearsal.frames = REHEARSE_FRAMES;
          rehearseFlight(key, { x: -20 * frame.size.width, y: 0, width: 100, height: 100 });
        }
      }
    }
    const haze = hazeRef.current;
    if (!AS_BEFORE && !composer && !frozen && now < spacing.until && now - spacing.at >= SPACE_EVERY_MS) {
      const cam = cameraGridRef.current;
      const fog = scene.fog as THREE.Fog;
      setScreenReach(halfY, halfX / halfY);
      haze.to = spaceOut(
        spacedRef.current,
        {
          x: camera.position.x,
          y: camera.position.y,
          panX: cam.camX,
          panY: cam.camY,
          halfX,
          halfY,
          seesX: spacing.seesX,
          seesY: spacing.seesY,
          scroll: newCumScroll,
          haze: haze.now,
          through: (depth) => 1 - THREE.MathUtils.smoothstep(depth, fog.near, fog.far),
          panned: Math.hypot(cam.camX - spacing.panX, cam.camY - spacing.panY),
          moved: spacing.moved,
          goesAway: (place) => comesCloser(place, cam),
          hidden: (chunkX, chunkY) => !inReach(chunkX - cam.cx, chunkY - cam.cy, cam.reach),
        },
        cam.down
      );
      spacing.at = now;
      spacing.moved = 0;
      spacing.panX = cam.camX;
      spacing.panY = cam.camY;
    }
    if (!AS_BEFORE && moving && scene.fog instanceof THREE.Fog && Math.abs(haze.to - haze.now) > 0.05) {
      if (!haze.far) {
        haze.near = scene.fog.near;
        haze.far = scene.fog.far;
      }
      const pans = 2 * (moved - Math.abs(depthStep)) > Math.abs(depthStep);
      const { pace } = cameraGridRef.current;
      const stops = pace < HAZE_STOP_PACE && Math.abs(depthStep) / dt < 0.8 * pace;
      const over = pans ? HAZE_PAN_MS : stops ? HAZE_STOP_MS : HAZE_SCROLL_MS;
      haze.now += (haze.to - haze.now) * (1 - Math.exp(-dt / over));
      scene.fog.near = haze.near + haze.now;
      scene.fog.far = haze.far + haze.now;
    }

    const debugEl = debugElRef?.current;
    if (debugEl) {
      debugEl.textContent =
        `pos    x:${s.basePos.x.toFixed(0).padStart(7)}  y:${s.basePos.y.toFixed(0).padStart(7)}\n` +
        `chunk  cx:${String(cx).padStart(3)}  cy:${String(cy).padStart(3)}\n` +
        `vel.z  ${s.velocity.z.toFixed(3).padStart(8)}  zoom:${isZooming ? "Y" : "N"}\n` +
        `cumScroll  ${newCumScroll.toFixed(1)}`;
    }

    // Also when the window's shape asks for more of the lattice, or less.
    const key = `${cx},${cy},${cz},${reach.x},${reach.y}`;
    if (key !== s.lastChunkKey) {
      s.pendingChunk = { cx, cy, cz };
      s.lastChunkKey = key;
    }

    const throttleMs = getChunkUpdateThrottleMs(isZooming, Math.abs(s.velocity.z));

    if (!composer && s.pendingChunk && shouldThrottleUpdate(s.lastChunkUpdate, throttleMs, now)) {
      const { cx: ucx, cy: ucy, cz: ucz } = s.pendingChunk;
      s.pendingChunk = null;
      s.lastChunkUpdate = now;

      setChunks(
        latticeOffsets(reach).map((o) => ({
          key: `${ucx + o.dx},${ucy + o.dy},${ucz + o.dz},v${tuningGenVersion ?? 0}`,
          cx: ucx + o.dx,
          cy: ucy + o.dy,
          cz: ucz + o.dz,
        }))
      );
    }
  });

  React.useEffect(() => {
    const s = state.current;
    s.basePos = { x: camera.position.x, y: camera.position.y, z: INITIAL_CAMERA_Z };
    if (COMPOSED) return;

    setChunks(
      latticeOffsets(reachOf((camera as THREE.PerspectiveCamera).fov, size)).map((o) => ({
        key: `${o.dx},${o.dy},${o.dz},v${tuningGenVersion ?? 0}`,
        cx: o.dx,
        cy: o.dy,
        cz: o.dz,
      }))
    );
  }, [camera]);

  React.useEffect(() => {
    if (!tuningGenVersion || COMPOSED) return;
    const { cx, cy, cz, reach } = cameraGridRef.current;
    setChunks(
      latticeOffsets(reach).map((o) => ({
        key: `${cx + o.dx},${cy + o.dy},${cz + o.dz},v${tuningGenVersion}`,
        cx: cx + o.dx,
        cy: cy + o.dy,
        cz: cz + o.dz,
      }))
    );
  }, [tuningGenVersion]);

  return (
    <>
      {chunks.map((chunk) => (
        <Chunk
          key={chunk.key}
          cx={chunk.cx}
          cy={chunk.cy}
          cz={chunk.cz}
          media={media}
          cameraGridRef={cameraGridRef}
          registryRef={planeRegistryRef}
          spacedRef={spacedRef}
          onMediaClick={onMediaClick}
          showLabel={!!debugElRef && (showGuides ?? true)}
        />
      ))}
      {placed.map((run) => (
        <MediaPlane
          key={run.key}
          run={run}
          composer={composer}
          position={new THREE.Vector3(run.x, run.y, INITIAL_CAMERA_Z - run.depth)}
          scale={sizeOf(run)}
          mediaPool={media}
          mediaIndex={run.picture}
          depthPhase={0}
          chunkIndex={0}
          chunkCx={0}
          chunkCy={0}
          chunkCz={0}
          cameraGridRef={cameraGridRef}
          registryRef={planeRegistryRef}
          spacedRef={spacedRef}
          onMediaClick={onMediaClick}
        />
      ))}
      {splashSrc && onSplashReady && (
        <SplashPlane
          src={splashSrc}
          aspect={splashAspect ?? 16 / 9}
          cameraGridRef={cameraGridRef}
          onReady={onSplashReady}
          onGone={onSplashGone}
        />
      )}
    </>
  );
}

/**
 * The scene's background and fog follow the background setting (`src/settings`),
 * so planes still fade into the page. Set on the objects the props created,
 * so nothing remounts, and only once a background is set: until then the
 * props' white stands.
 */
function SceneColours() {
  const scene = useThree((state) => state.scene);
  const invalidate = useThree((state) => state.invalidate);
  React.useEffect(() => {
    const apply = () => {
      const bg = backgroundOf(getSettings());
      if (bg === "#ffffff" && !scene.userData.siteColoured) return;
      scene.userData.siteColoured = true;
      if (scene.background instanceof THREE.Color) scene.background.set(bg);
      scene.fog?.color.set(bg);
      invalidate();
    };
    apply();
    return subscribeSettings(apply);
  }, [scene, invalidate]);
  return null;
}

export function InfiniteCanvasScene({
  media,
  onMediaClick,
  showFps = false,
  showControls = false,
  showDebug = false,
  showTuning = false,
  cameraFov = 60,
  cameraNear = 1,
  // Past the fog, or images would pop in where the camera stops seeing.
  cameraFar = COMPOSED ? Math.max(500, fogOf(KIND, COME).far + 40) : 500,
  fogNear = COMPOSED ? fogOf(KIND, COME).near : 240,
  fogFar = COMPOSED ? fogOf(KIND, COME).far : 480,
  backgroundColor = "#ffffff",
  fogColor = "#ffffff",
  splashSrc,
  splashAspect,
  onSplashReady,
  onSplashGone,
}: InfiniteCanvasProps) {
  const debugElRef = React.useRef<HTMLDivElement>(null);
  const isTouchDevice = useIsTouchDevice();
  // At most 2 device pixels per CSS pixel on touch screens: 1.25, as it was,
  // drew a phone's gallery at 42% of a 3x screen's pixels and stretched it,
  // softer than on a computer (the owner, 7 Nov). At 2, a gallery image's
  // ~250px at most is ~500 pixels, which its 512px texture holds
  // (texture-manager.ts).
  // A computer draws at its screen's own 2 too since 23 Dec (1.5 before: every
  // photo a little soft on a retina screen), unless it can't keep up (keepsUp).
  const [slow, setSlow] = React.useState(false);
  const dpr = Math.min(window.devicePixelRatio || 1, isTouchDevice || !(slow || AS_BEFORE) ? 2 : 1.5);
  const [tuningGenVersion, setTuningGenVersion] = React.useState(0);
  const [panelOpen, setPanelOpen] = React.useState(false);
  const [showGuides, setShowGuides] = React.useState(false);
  const [tv, setTv] = React.useState({
    itemsPerChunk: tuning.itemsPerChunk,
    minSize: tuning.minSize,
    maxSize: tuning.maxSize,
    depthFadeNear: tuning.depthFadeNear,
    depthFadeStart: tuning.depthFadeStart,
    depthFadeEnd: tuning.depthFadeEnd,
    zSpread: tuning.zSpread,
  });

  const bumpGen = () => {
    clearPlaneCache();
    forgetLeftBehind();
    forgetPictures();
    setTuningGenVersion((v) => v + 1);
  };

  // Stable reference — prevents R3F from resetting camera position on every parent re-render
  const cameraPos = React.useMemo<[number, number, number]>(() => [0, 0, INITIAL_CAMERA_Z], []);

  // The frame loop stops while the project page covers the canvas. It has to go
  // through the prop: R3F re-applies `frameloop` whenever the Canvas re-renders.
  // The planes step per frame, not per second, so they pick up where they were.
  const [paused, setPaused] = React.useState(false);
  React.useEffect(() => onCanvasPaused(setPaused), []);
  // And while another page covers the gallery (view-shrink.ts).
  const [covered, setCovered] = React.useState(false);
  React.useEffect(() => onGalleryCovered(setCovered), []);

  if (!media.length) return null;

  return (
    <KeyboardControls map={KEYBOARD_MAP}>
      <div className={styles.container}>
        <Canvas
          camera={{ position: cameraPos, fov: cameraFov, near: cameraNear, far: cameraFar }}
          dpr={dpr}
          frameloop={paused || covered ? "never" : "always"}
          flat
          // Smoothed edges on a computer (20 Dec; off since the template):
          // without them an image's edge, moving less than a pixel a frame as a
          // scroll settles, jumped a whole pixel every few frames, a shimmer on
          // the slow tail. No dropped frames added at 120Hz. Phones' pixels are
          // too small to show it, and their GPUs have less to spare.
          gl={{ antialias: !isTouchDevice, powerPreference: "high-performance" }}
          className={styles.canvas}
        >
          <color attach="background" args={[backgroundColor]} />
          <fog attach="fog" args={[fogColor, fogNear, fogFar]} />
          <SceneColours />
          <AdaptiveFov baseFov={cameraFov} />
          {!isTouchDevice && !slow && !AS_BEFORE && <KeepsUp onSlow={() => setSlow(true)} />}
          <SceneController
            media={media}
            onMediaClick={onMediaClick}
            debugElRef={showDebug ? debugElRef : undefined}
            tuningGenVersion={tuningGenVersion}
            showGuides={showGuides}
            splashSrc={splashSrc}
            splashAspect={splashAspect}
            onSplashReady={onSplashReady}
            onSplashGone={onSplashGone}
          />
          {showFps && <Stats className={styles.stats} />}
        </Canvas>

        {showControls && (
          <div className={styles.controlsPanel}>
            {isTouchDevice ? (
              <>
                <b>Drag</b> Pan · <b>Pinch</b> Zoom
              </>
            ) : (
              <>
                <b>WASD</b> Move · <b>QE</b> Up/Down · <b>Scroll</b> Zoom
              </>
            )}
          </div>
        )}
        {showDebug && <div ref={debugElRef} className={styles.debugPanel} />}
        {showTuning && (
          <div className={styles.tuningPanel}>
            <div className={styles.tuningPanelHeader}>
              <span>Tuning</span>
              <button type="button" className={styles.tuningToggle} onClick={() => setPanelOpen((o) => !o)}>
                {panelOpen ? "−" : "+"}
              </button>
            </div>
            {panelOpen && (
              <>
                <label>
                  <span className={styles.labelRow}>
                    Density {tv.itemsPerChunk}
                    <span className={styles.info} data-tip="Images per chunk cell. Higher = denser canvas.">
                      ⓘ
                    </span>
                  </span>
                  <input
                    type="range"
                    min={1}
                    max={4}
                    step={1}
                    value={tv.itemsPerChunk}
                    onChange={(e) => {
                      const v = +e.target.value;
                      tuning.itemsPerChunk = v;
                      setTv((t) => ({ ...t, itemsPerChunk: v }));
                      bumpGen();
                    }}
                  />
                </label>
                <label>
                  <span className={styles.labelRow}>
                    Min size {tv.minSize}
                    <span className={styles.info} data-tip="Smallest image size in world units.">
                      ⓘ
                    </span>
                  </span>
                  <input
                    type="range"
                    min={10}
                    max={50}
                    value={tv.minSize}
                    onChange={(e) => {
                      const v = +e.target.value;
                      tuning.minSize = v;
                      setTv((t) => ({ ...t, minSize: v }));
                      bumpGen();
                    }}
                  />
                </label>
                <label>
                  <span className={styles.labelRow}>
                    Max size {tv.maxSize}
                    <span className={styles.info} data-tip="Largest image size in world units.">
                      ⓘ
                    </span>
                  </span>
                  <input
                    type="range"
                    min={15}
                    max={70}
                    value={tv.maxSize}
                    onChange={(e) => {
                      const v = +e.target.value;
                      tuning.maxSize = v;
                      setTv((t) => ({ ...t, maxSize: v }));
                      bumpGen();
                    }}
                  />
                </label>
                <label>
                  <span className={styles.labelRow}>
                    Fade in end {tv.depthFadeNear}
                    <span
                      className={styles.info}
                      data-tip="Depth at which images reach full opacity after entering. Lower = faster fade-in."
                    >
                      ⓘ
                    </span>
                  </span>
                  <input
                    type="range"
                    min={5}
                    max={150}
                    step={5}
                    value={tv.depthFadeNear}
                    onChange={(e) => {
                      const v = +e.target.value;
                      tuning.depthFadeNear = v;
                      setTv((t) => ({ ...t, depthFadeNear: v }));
                    }}
                  />
                </label>
                <label>
                  <span className={styles.labelRow}>
                    Fade out start {tv.depthFadeStart}
                    <span
                      className={styles.info}
                      data-tip="Depth at which images begin fading out. Higher = images stay fully visible longer."
                    >
                      ⓘ
                    </span>
                  </span>
                  <input
                    type="range"
                    min={50}
                    max={950}
                    step={10}
                    value={tv.depthFadeStart}
                    onChange={(e) => {
                      const v = +e.target.value;
                      tuning.depthFadeStart = v;
                      setTv((t) => ({ ...t, depthFadeStart: v }));
                    }}
                  />
                </label>
                <label>
                  <span className={styles.labelRow}>
                    Cycle length {tv.depthFadeEnd}
                    <span
                      className={styles.info}
                      data-tip="Full depth cycle before an image wraps back. Higher = longer between repeat appearances."
                    >
                      ⓘ
                    </span>
                  </span>
                  <input
                    type="range"
                    min={300}
                    max={2000}
                    step={10}
                    value={tv.depthFadeEnd}
                    onChange={(e) => {
                      const v = +e.target.value;
                      tuning.depthFadeEnd = v;
                      setTv((t) => ({ ...t, depthFadeEnd: v }));
                      bumpGen();
                    }}
                  />
                </label>
                <label>
                  <span className={styles.labelRow}>
                    Z spacing {tv.zSpread}
                    <span
                      className={styles.info}
                      data-tip="How spread out images are across the depth cycle. High = images at very different depths (more Z gap). Low = images clustered at similar depths."
                    >
                      ⓘ
                    </span>
                  </span>
                  <input
                    type="range"
                    min={50}
                    max={tv.depthFadeEnd}
                    step={10}
                    value={Math.min(tv.zSpread, tv.depthFadeEnd)}
                    onChange={(e) => {
                      const v = +e.target.value;
                      tuning.zSpread = v;
                      setTv((t) => ({ ...t, zSpread: v }));
                      bumpGen();
                    }}
                  />
                </label>
                {showDebug && (
                  <button
                    type="button"
                    className={styles.tuningToggle}
                    style={{ alignSelf: "flex-start", marginTop: 4 }}
                    onClick={() => setShowGuides((g) => !g)}
                  >
                    {showGuides ? "Hide guides" : "Show guides"}
                  </button>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </KeyboardControls>
  );
}
