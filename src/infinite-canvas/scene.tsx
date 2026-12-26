import { KeyboardControls, Stats, useKeyboardControls } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import * as React from "react";
import * as THREE from "three";
import {
  dropHomePicture,
  endRehearsal,
  getCameraGoal,
  getHeroTween,
  getHomePicture,
  getLentPicture,
  getMediaOverride,
  isCanvasFrozen,
  setCameraGoal,
  isDimmedPlane,
  isHeroLeaving,
  isPlaneHidden,
  isPlaneOpening,
  isRehearsing,
  isCanvasDimmed,
  lendPicture,
  onCanvasPaused,
  rehearseFlight,
  setHeroScreenRect,
  stageTransitionSource,
  takeSwapWaiter,
} from "~/src/project/transition-origin";
import { filmTime, loopTime, VIDEO_WAY } from "~/src/project/video-way";
import { type FrameClock, frameClock } from "~/src/frame-clock";
import { backgroundOf, getSettings, subscribeSettings } from "~/src/settings/store";
import { previewsMayPlay } from "~/src/splash/hold";
import { useIsTouchDevice } from "~/src/use-is-touch-device";
import { clamp, lerp } from "~/src/utils";
import {
  DEEPEST,
  FADE_IN_LATE_MS,
  FADE_IN_NEAR_MS,
  FADE_MS,
  INITIAL_CAMERA_Z,
  INVIS_THRESHOLD,
  KEYBOARD_SPEED,
  MAX_VELOCITY,
  MOTION_FRAME_MS,
  PACE_EASE_MS,
  PARALLAX_AMOUNT,
  REST_LEAVE_MS,
  REST_SETTLE_MS,
  REST_SPEED,
  SPLASH_FADES,
  SPLASH_FAR,
  SPLASH_NEAR,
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
} from "./constants";
import { Composer, type Eye, FOCUS, fogOf, type Run, rulesFor, throughFog } from "./composer";
import styles from "./style.module.css";
import { COME } from "./look";
import {
  decidePreviews,
  giveBackPreview,
  keepPreview,
  lendPreview,
  pictureTexture,
  previewTexture,
  readyPreview,
  wantPreview,
} from "./previews";
import {
  getTexture,
  holdTexture,
  isLoaded,
  isLost,
  largeOf,
  pictureArrivals,
  reloadTextures,
  setPool,
  TAKES_LARGE,
  uploadTextures,
  wantNow,
  wantSoon,
} from "./texture-manager";
import { askTilt, readTilt, startTilt } from "./tilt";
import type { InfiniteCanvasProps, MediaItem } from "./types";
import { galleryScale, galleryShown, onGalleryCovered } from "./view-shrink";
import { type WheelFlow, wheelFlow } from "./wheel";

const PLANE_GEOMETRY = new THREE.PlaneGeometry(1, 1);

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

/** How strongly each mounted plane shows, for the first flight's rehearsal: it takes one nobody can see. */
type PlaneRegistry = Map<string, number>;

/** An image another one slides over is gone over about this long. */
const MAKES_WAY_MS = 100;
/** On a screen this many pixels tall the 1000px copy (a phone's 600px) is too small for an image standing large. */
const LARGE_FROM_PX = 1500;
/** Going sideways and through depth slower than this, in units a millisecond, it's a pan. */
const PANS_BELOW = 0.05;
/** The composer's images are put in place, and taken away, at most this often. */
const PLACE_EVERY_MS = 60;
/** A drag let go glides on for about its speed (a motion frame's) times this. */
const GLIDES_ON = 1 / VELOCITY_LERP + 1 / (1 - VELOCITY_DECAY);
/** An image's size: one object each, so nothing redraws for it. */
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
/** No frame for this long: the page was out of sight. */
const AWAY_MS = 1000;
/** The pointer moved more than this between press and release: a pan, not a click. */
const CLICK_SLOP_PX = 6;
/** An image showing less than this can't be clicked, and the cursor doesn't offer it. */
const CLICK_MIN_STRENGTH = 0.05;
/** The last touch stopped a gallery that was still gliding: that's what it was for, so its tap opens nothing (an iPhone list does the same). */
let caughtGlide = false;

/** How strongly an image shows against the page: by its opacity, which the fog is already in (MediaPlane). */
function strengthOf(mesh: THREE.Object3D, camera: THREE.Camera) {
  const material = (mesh as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined;
  if (!material || Array.isArray(material) || !mesh.visible || !mesh.parent) return 0;
  const depth = camera.position.z - mesh.parent.position.z;
  if (depth >= (camera as THREE.PerspectiveCamera).far) return 0;
  return material.opacity;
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

/** Flying past the camera an image fades for at least this long: they're large by then, and a sixteenth of a second
 *  looked like a flicker (the owner, 25 Dec). */
const PASSES_MS = 260;
/** …and over at least this much depth: as a scroll sets off, its speed isn't known yet. */
const PASSES_OVER = 50;
/** How strongly an image this close to the camera shows, by its own two depths: from `gone` it starts to show, at `whole` it's all there. */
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
  camX: number;
  camY: number;
  /** This frame's move through depth, applied to image depth offsets (not camera). */
  scrollDelta: number;
  /** The way it scrolls, or last did: down, as a visit starts. */
  down: boolean;
  /** How long this frame lasted, in milliseconds. */
  frameMs: number;
  /** How settled the gallery is, 0 while it moves to 1 at rest. */
  rest: number;
  /** Its speed through depth, eased, in units a millisecond. */
  pace: number;
  /** Running sum of all scrollDelta values since session start. */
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
  cameraGridRef,
  registryRef,
  onMediaClick,
}: {
  /** The image it draws (composer.ts), which has its place, depth and picture. */
  run: Run;
  composer: Composer;
  position: THREE.Vector3;
  scale: THREE.Vector3;
  mediaPool: MediaItem[];
  cameraGridRef: React.RefObject<CameraGridState>;
  registryRef: React.RefObject<PlaneRegistry>;
  onMediaClick?: (item: MediaItem, rect: { x: number; y: number; width: number; height: number }) => void;
}) {
  const screenPixels = useThree((state) => state.size.height * state.viewport.dpr);
  const groupRef = React.useRef<THREE.Group>(null);
  const meshRef = React.useRef<THREE.Mesh>(null);
  const materialRef = React.useRef<THREE.MeshBasicMaterial>(null);

  const regKey = placed.key;
  React.useEffect(() => {
    const registry = registryRef.current;
    return () => {
      registry.delete(regKey);
      if (VIDEO_WAY) dropHomePicture(regKey);
    };
  }, [regKey, registryRef]);

  const localState = React.useRef({
    opacity: 0,
    ready: false,
    /** How deep it is, and where, as last drawn: on its way to and from a project that's its place in the gallery. */
    depth: placed.depth,
    x: placed.x,
    y: placed.y,
    /** The media item whose texture has finished loading. */
    readyFor: null as MediaItem | null,
    /** Since its picture came, if it had to wait for it, in milliseconds; past FADE_IN_LATE_MS it no longer matters. */
    since: Number.POSITIVE_INFINITY,
    /** With a way to come in (come.ts): what the camera's side leaves of it, how far it has come to the cursor (hover) and
     *  back from a project (lit), and its size by its own (the composer's). */
    near: 0,
    held: 0,
    lit: 1,
    shows: 0,
    grown: 1,
  });

  // The picture it was placed with: given another (composer.ts, standIns) it's a new plane.
  const [picture] = React.useState(placed.picture);
  // A project closed on a different image than it opened on leaves that image on this plane.
  const [override, setOverride] = React.useState(() => getMediaOverride(regKey));
  const media = override ?? mediaPool[picture];
  // Standing large it takes a larger copy, where the screen has the pixels for
  // it, as soon as that's there; until then the usual one. (It waited for it at
  // first, and came up late and pale.)
  const sharpRef = React.useRef<THREE.Texture | null>(null);
  const sharper = TAKES_LARGE && !override && placed.size === "large" && screenPixels > LARGE_FROM_PX ? media : null;
  // A video's loop, at the size of the copy it stands in for.
  const loopUrl = sharper ? media.preview : (media.previewSmall ?? media.preview);
  React.useEffect(() => {
    if (!sharper) return;
    const large = largeOf(sharper);
    const letGo = holdTexture(large);
    // It can come in once it's no longer asked for (a project closed on another
    // image meanwhile): then it would be drawn over that one.
    let wanted = true;
    getTexture(large, (tex) => {
      if (wanted) sharpRef.current = tex;
    });
    return () => {
      wanted = false;
      sharpRef.current = null;
      letGo();
    };
  }, [sharper]);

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

  useFrame((_state) => {
    const material = materialRef.current;
    const mesh = meshRef.current;
    const state = localState.current;

    let heroTw = getHeroTween(regKey);
    // The composer moves it, whether or not its picture has arrived (SceneController).
    if (!heroTw) {
      state.depth = placed.depth;
      // Two that rest one over the other drift apart (composer.ts, parts).
      state.x = placed.x;
      state.y = placed.y;
      // Nothing drawn yet.
      if (!mesh) registryRef.current.set(regKey, 0);
    }

    const wanted = getMediaOverride(regKey);
    if (wanted !== override) setOverride(wanted);
    // Still waiting for its image while on screen (near enough, in front of
    // the fog, within the view), or carrying a closing project's image: its
    // download goes next (texture-manager.ts). Then those beside the window,
    // a pan away; the rest wait their turn.
    if (state.readyFor !== media) {
      const cam = cameraGridRef.current;
      const camera = _state.camera as THREE.PerspectiveCamera;
      const reach = state.depth * Math.tan((camera.fov * Math.PI) / 360) + Math.max(placed.width, placed.height) / 2;
      const near = state.depth < ((_state.scene.fog as THREE.Fog | null)?.far ?? Number.POSITIVE_INFINITY);
      const onScreen = near && Math.abs(state.x - cam.camX) < reach * camera.aspect && Math.abs(state.y - cam.camY) < reach;
      if (wanted || onScreen) wantNow(media);
      else if (near) wantSoon(media);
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
        const homeward = heroTw.mode === "out" && !isRehearsing();
        if (homeward) {
          // It goes home as the image the page closed on: the composer keeps
          // room for that one's shape from here on, and counts it as shown.
          if (override) {
            placed.width = placed.height * (override.width / override.height);
            placed.picture = Math.max(0, mediaPool.indexOf(override));
          }
          // It keeps its depth there, and lands clear of the others.
          const cam = _state.camera as THREE.PerspectiveCamera;
          const halfY = Math.tan((cam.fov * Math.PI) / 360);
          const halfX = (halfY * _state.size.width) / _state.size.height;
          const wish = Math.max(clamp(state.depth, LAND_NEAR, LAND_FAR), placed.whole);
          state.depth = placed.depth = composer.landing(placed, wish, { x: placed.x, y: placed.y, halfX, halfY });
          placed.home = composer.scroll;
          // The video's loop gets ready to go on from there as it lands.
          const home = getHomePicture(regKey);
          if (home && loopUrl) {
            const moving = home.picture instanceof HTMLVideoElement && !home.picture.paused;
            readyPreview(loopUrl, loopTime(home.item, home.at() + (moving ? heroTw.durationMs / 1000 : 0)));
          }
          if (COME) {
            placed.come = 1;
            state.grown = 1;
          }
        }
        const slot = slotNow();
        // Turned back before it landed (Escape mid-flight): from as strong as it is.
        if (heroTw.mode === "out" && mesh.visible && !heroTw.handed) slot.o = state.opacity;
        // The canvas slot this plane belongs to. Its place and depth stop
        // updating the moment this branch takes over, so they still hold the
        // position the plane had when it was clicked — that is home.
        const home = {
          x: state.x,
          y: state.y,
          z: INITIAL_CAMERA_Z - state.depth,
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

      // Flying to or from the project page: the still, which the page shows;
      // a video that flies as it is (?video=a, b), that.
      const home = run.mode === "out" ? getHomePicture(regKey) : null;
      if (home) home.texture ??= pictureTexture(home.picture);
      const lent = getLentPicture();
      const own = lent?.key === regKey && lent.item === media && !isPlaneHidden(regKey);
      const map = home?.texture ?? (own && loopUrl ? (previewTexture(loopUrl, true) ?? material.map) : texture);
      if (map && material.map !== map) material.map = map;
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
      registryRef.current.set(regKey, 0);

      if (p >= 1 && !heroTw.done) {
        heroTw.done = true;
        heroTw.onArrive?.();
      }
      return;
    }
    if (heroRunRef.current) heroRunRef.current = null;
    if (mesh.renderOrder !== 0) mesh.renderOrder = 0;

    const { depth } = state;
    const group = groupRef.current;
    if (group) group.position.set(state.x, state.y, INITIAL_CAMERA_Z - depth);

    const cam = cameraGridRef.current;
    if (depth > DEEPEST || depth <= 0) {
      state.opacity = 0;
      material.opacity = 0;
      material.depthWrite = false;
      mesh.visible = false;
      registryRef.current.set(regKey, 0);
      return;
    }

    // They fade in the fog, and come into focus as the gallery rests.
    const farFade = Math.sqrt(lerp(throughFog(depth, cam.pace), depth < FOCUS ? 1 : 0, cam.rest));
    const nearFade = passing(depth, placed.gone, placed.whole, cam.rest, cam.pace);
    // One that had to wait for its picture comes up slowly.
    const late = Math.min(1, state.since / FADE_IN_LATE_MS);
    if (late < 1) state.since += cam.frameMs;
    const byDepth = nearFade * farFade * farFade * late * late * (3 - 2 * late);
    // They step back where another slides over them, and stay out for a pass they missed (composer.ts).
    const naturalTarget = placed.on && !placed.out ? byDepth * placed.clear * composer.rising(placed) : 0;

    // While the project-page overlay owns this image, the plane vanishes instantly
    // (the overlay <img> is painted exactly over it) and fades back in on release.
    // Non-hero planes fade out softly while a transition is in flight.
    const hidden = isPlaneHidden(regKey);
    if (hidden) state.opacity = 0;

    const hovered = hoveredImage !== null && hoveredImage === mesh && placed.here;
    const target =
      hidden || isDimmedPlane(regKey)
        ? 0
        : hovered
          ? naturalTarget + (1 - naturalTarget) * HOVER_GAIN * nearFade
          : naturalTarget;
    if (isPlaneOpening(regKey)) {
      // As it is, until it flies.
    } else if (COME) {
      // How it comes into sight follows its depth (come.ts, composer.ts). The rest as below: past the camera with its
      // depth, to full strength under the cursor, out of sight while a project is open.
      const ease = (over: number) => 1 - Math.exp(-cam.frameMs / over);
      state.near = lerp(
        state.near,
        nearFade,
        ease(nearFade > state.near && depth < 1.6 * placed.whole ? FADE_IN_NEAR_MS : FADE_MS)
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
    } else {
      const fromCamera = target > state.opacity && depth < 1.6 * placed.whole && !hovered;
      const share = 1 - Math.exp(-cam.frameMs / (fromCamera ? FADE_IN_NEAR_MS : FADE_MS));
      state.opacity = target < INVIS_THRESHOLD && state.opacity < INVIS_THRESHOLD ? 0 : lerp(state.opacity, target, share);
      // Making way for one that slides over it, it goes at once.
      if (placed.clear < state.opacity) state.opacity = Math.max(placed.clear, state.opacity * Math.exp(-cam.frameMs / MAKES_WAY_MS));
      // Passing the camera it goes with its depth, not after it: late, it was
      // still there, and huge. The one under the cursor too (the owner, 24 Dec):
      // kept at full strength, it swelled over most of the window.
      state.opacity = Math.min(state.opacity, cam.rest > 0.5 ? 1 : nearFade);
    }

    // They come into sight one after another.
    if (!COME && !hidden && !isDimmedPlane(regKey))
      state.opacity = composer.show(placed, state.opacity, naturalTarget);

    material.opacity = state.opacity;
    const isVisible = state.opacity > INVIS_THRESHOLD;
    mesh.visible = isVisible;

    // A video with a preview plays it (previews.ts): the nearest, most visible
    // few do; a closed project's image (an override) keeps the still, which the
    // swap home waits for.
    if (loopUrl && texture) {
      // Only on screen: a plane off it (but still in the scene) doesn't play.
      const at = mesh.matrixWorld.elements;
      SCREEN_PROBE.set(at[12], at[13], at[14]).project(_state.camera);
      const onScreen = SCREEN_PROBE.z < 1 && Math.abs(SCREEN_PROBE.x) < 1.1 && Math.abs(SCREEN_PROBE.y) < 1.1;
      const may = isVisible && onScreen && (VIDEO_WAY !== null || !wanted) && previewsMayPlay();
      const allowed = may && galleryShown();
      if (allowed) {
        const cam = _state.camera.position;
        const distance = Math.max(1, Math.hypot(at[12] - cam.x, at[13] - cam.y, at[14] - cam.z));
        wantPreview(loopUrl, (state.opacity * displayScale.y) / distance);
      }
      let shown = (allowed && previewTexture(loopUrl)) || texture;
      if (VIDEO_WAY) {
        // Standing still (the index opens, or four others play) it keeps the
        // frame it's on. A film that has just come home keeps its own picture
        // until the loop plays from there.
        if (may && !allowed) keepPreview(loopUrl);
        const home = getHomePicture(regKey);
        if (home) giveBackPreview(loopUrl);
        const loop = may ? previewTexture(loopUrl, !home) : null;
        shown = loop ?? (isVisible ? home?.texture : null) ?? texture;
        if (home && shown !== home.texture) dropHomePicture(regKey);
      }
      if (material.map !== shown) material.map = shown;
    }

    // Shrinking away as the index opens, or growing back (view-shrink.ts).
    const viewScale = galleryScale(regKey, depth) * state.grown;
    mesh.scale.set(displayScale.x * viewScale, displayScale.y * viewScale, 1);

    registryRef.current.set(regKey, state.opacity);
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
        // What the canvas's cursor looks for (imageUnder), and the image under it (composer.ts, look).
        userData={{ clickable: true, run: placed }}
        onClick={(e) => {
          const mesh = meshRef.current;
          // One image at a time: a double click, or a second image clicked in
          // the moment before the page is up, opened that one as well.
          if (!mesh || !onMediaClick || !galleryShown() || isCanvasFrozen()) return;

          // A press that moved is a pan that happened to end where it began, not
          // a click; on a touch screen the browser tells the two apart itself
          // (asked of the screen too: Safari calls a tap's click a mouse's).
          const { pointerType } = e.nativeEvent as unknown as PointerEvent;
          const touched = pointerType === "touch" || window.matchMedia("(pointer: coarse)").matches;
          if (!touched && e.delta > CLICK_SLOP_PX) return;
          if (touched && caughtGlide) return;
          // Nor can an image nobody sees be clicked: lost in the fog it still lay
          // under the pointer, and one click in nine on empty white opened one.
          if (strengthOf(mesh, e.camera) < CLICK_MIN_STRENGTH) return;

          // depthTest is off, so the visually topmost image may not be the closest in 3D.
          // Yield to any intersected mesh that shows meaningfully more.
          const mine = strengthOf(mesh, e.camera);
          const shouldDefer = e.intersections.some((hit) => hit.object !== mesh && strengthOf(hit.object, e.camera) > mine + 0.05);
          if (shouldDefer) return;

          e.stopPropagation();
          stageTransitionSource(regKey);
          // The video that's clicked goes as it is (?video=a, b): its loop is
          // the page's until the film shows.
          const preview = loopUrl;
          const showing = (mesh.material as THREE.MeshBasicMaterial).map;
          const home = getHomePicture(regKey);
          const video = VIDEO_WAY && preview && showing === previewTexture(preview, true) ? lendPreview(preview) : null;
          if (video && preview) {
            if (VIDEO_WAY === "a") video.pause();
            else if (video.paused) video.play().catch(() => {});
            lendPicture({
              key: regKey,
              item: media,
              picture: video,
              at: (later = 0) => filmTime(media, (video.currentTime + later) % (video.duration || Number.POSITIVE_INFINITY)),
              giveBack: () => giveBackPreview(preview),
            });
          } else if (home && showing === home.texture) {
            // Just home, and its loop isn't playing yet: the film's own picture.
            const { picture, at } = home;
            if (VIDEO_WAY === "a" && picture instanceof HTMLVideoElement) picture.pause();
            lendPicture({ key: regKey, item: media, picture, at: (later = 0) => at() + later, giveBack: () => {} });
          }
          onMediaClick(media, getMeshScreenRect(mesh, e.camera));
        }}
      >
        {/* They fade in the fog by their opacity (farFade), so they can come into focus at rest. */}
        <meshBasicMaterial ref={materialRef} transparent opacity={0} side={THREE.DoubleSide} depthTest={false} fog={false} />
      </mesh>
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
    // The stretch of depth it starts in. Leaving it means it has faded out past
    // the far end or passed behind the camera.
    cycle: Math.floor(initialAbsoluteZ / SPLASH_FAR),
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

    // The splash is seen once: scrolled out past the far fade, or back behind
    // the camera, it retires, and the parent unmounts it.
    if (Math.floor(state.absoluteZOffset / SPLASH_FAR) !== state.cycle) {
      state.gone = true;
      state.opacity = 0;
      material.opacity = 0;
      mesh.visible = false;
      onGone?.();
      return;
    }
    // The splash starts at cover size, which may sit inside the near fade: that
    // ends below startZOffset, so it's fully there from the start.
    const nearFull = Math.min(SPLASH_NEAR, startZOffset * 0.8);
    const zOffset = ((state.absoluteZOffset % SPLASH_FAR) + SPLASH_FAR) % SPLASH_FAR;
    mesh.position.z = INITIAL_CAMERA_Z - zOffset;

    const depthFade =
      zOffset <= nearFull
        ? zOffset / nearFull
        : zOffset <= SPLASH_FADES
          ? 1
          : Math.max(0, 1 - (zOffset - SPLASH_FADES) / (SPLASH_FAR - SPLASH_FADES));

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
 *  Without this, a tall window holds little more than one column of images. */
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
    .map(({ object }) => ({ object, o: strengthOf(object, camera) }))
    .filter(({ o }) => o >= CLICK_MIN_STRENGTH);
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
  /** Sideways, what the drag and the keys ask for; through depth the wheel has its own (wheel). */
  targetVel: { x: number; y: number };
  basePos: { x: number; y: number; z: number };
  drift: { x: number; y: number };
  mouse: { x: number; y: number };
  lastMouse: { x: number; y: number };
  /** The wheel's and the trackpad's speed through depth (wheel.ts). */
  wheel: WheelFlow;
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
};

const createInitialState = (camZ: number): ControllerState => ({
  pointerOnCanvas: false,
  velocity: { x: 0, y: 0, z: 0 },
  targetVel: { x: 0, y: 0 },
  basePos: { x: 0, y: 0, z: camZ },
  drift: { x: 0, y: 0 },
  mouse: { x: 0, y: 0 },
  lastMouse: { x: 0, y: 0 },
  wheel: wheelFlow(),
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
});

function SceneController({
  media,
  onMediaClick,
  debugElRef,
  splashSrc,
  splashAspect,
  onSplashReady,
  onSplashGone,
}: {
  media: MediaItem[];
  onMediaClick?: (item: MediaItem, rect: { x: number; y: number; width: number; height: number }) => void;
  debugElRef?: React.RefObject<HTMLDivElement | null>;
  splashSrc?: string;
  splashAspect?: number;
  onSplashReady?: () => void;
  onSplashGone?: () => void;
}) {
  const { camera, gl, scene } = useThree();
  const isTouchDevice = useIsTouchDevice();
  const [, getKeys] = useKeyboardControls<keyof KeyboardKeys>();

  // On a touch screen the phone's turn leans the camera (tilt.ts): straight
  // away where no permission is needed, after the first swipe on an iPhone.
  React.useEffect(() => {
    if (isTouchDevice) startTilt();
  }, [isTouchDevice]);

  const state = React.useRef<ControllerState>(createInitialState(INITIAL_CAMERA_Z));
  const cameraGridRef = React.useRef<CameraGridState>({
    camX: 0,
    camY: 0,
    scrollDelta: 0,
    down: true,
    frameMs: MOTION_FRAME_MS,
    rest: 0,
    pace: 0,
    cumulativeScroll: 0,
  });
  const planeRegistryRef = React.useRef<PlaneRegistry>(new Map());
  /** The first flight's rehearsal: tries left, since when the gallery rests, frames left of the one going on. */
  const rehearsalRef = React.useRef({ tries: REHEARSE_TRIES, at: 0, frames: 0 });

  React.useEffect(() => setPool(media), [media]);

  // The gallery's images (composer.ts), and those of them in place now.
  const [composer] = React.useState(
    () =>
      new Composer(
        media.map(({ width, height, project }) => ({ aspect: width && height ? width / height : 1, project })),
        rulesFor(false),
        Math.floor(Math.random() * 4294967296),
        (picture) => isLoaded(media[picture]),
        (picture) => isLoaded(media[picture]),
        COME,
        (picture) => isLost(media[picture])
      )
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
      // When the fingers moved, not when this ran; unless the browser keeps
      // another clock for its events (or this one waited behind a stall).
      const now = performance.now();
      s.wheel.add(e.deltaY, Math.abs(now - e.timeStamp) < 250 ? e.timeStamp : now);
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
      caughtGlide = s.glide !== null && Math.hypot(s.velocity.x, s.velocity.y, s.velocity.z) > REST_SPEED * s.frameMs;
      if (s.glide) s.touchCarry = s.velocity.z / s.frameMs;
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
    canvas.addEventListener("webglcontextrestored", reloadTextures);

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
      canvas.removeEventListener("webglcontextrestored", reloadTextures);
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
    if (now - s.frameAt > AWAY_MS) {
      s.velocity = { x: 0, y: 0, z: 0 };
      s.targetVel = { x: 0, y: 0 };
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
      s.velocity.x = 0;
      s.velocity.y = 0;
      s.velocity.z = 0;
      s.wheel.stop();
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

    const velocityLerp = 1 - (1 - VELOCITY_LERP) ** k;
    s.velocity.x = lerp(s.velocity.x, s.targetVel.x, velocityLerp);
    s.velocity.y = lerp(s.velocity.y, s.targetVel.y, velocityLerp);
    // Through depth the wheel sets the speed itself (wheel.ts). Applied to the
    // images' depth, not to the camera's.
    s.velocity.z = frozen ? 0 : s.wheel.step(dt, now) * MOTION_FRAME_MS;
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
      s.wheel.stop();
      moves = 1;
    }

    s.basePos.x += s.velocity.x * moves;
    s.basePos.y += s.velocity.y * moves;
    // s.basePos.z intentionally not updated — camera Z is fixed at INITIAL_CAMERA_Z

    const decay = VELOCITY_DECAY ** k;
    s.targetVel.x *= decay;
    s.targetVel.y *= decay;

    // Camera moves only in XY; Z is fixed so all images stay in the same depth reference frame
    camera.position.set(s.basePos.x + s.drift.x, s.basePos.y + s.drift.y, INITIAL_CAMERA_Z);

    const depthStep = s.velocity.z * moves;
    const was = cameraGridRef.current;
    const newCumScroll = was.cumulativeScroll + depthStep;
    cameraGridRef.current = {
      camX: s.basePos.x,
      camY: s.basePos.y,
      scrollDelta: depthStep,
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
    const halfY = Math.tan(((camera as THREE.PerspectiveCamera).fov * Math.PI) / 360);
    const eye: Eye = { x: s.basePos.x, y: s.basePos.y, halfX: (halfY * frame.size.width) / frame.size.height, halfY };
    composer.setRules(rulesFor(halfY > eye.halfX));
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

    const moving = Math.abs(s.velocity.x) + Math.abs(s.velocity.y) + Math.abs(s.velocity.z) > 0.01;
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
        const unseen = [...planeRegistryRef.current].filter(([, shows]) => shows === 0).map(([key]) => key);
        const key = unseen[(rehearsal.tries * 7) % Math.max(1, unseen.length)];
        rehearsal.tries--;
        rehearsal.at = now;
        if (key) {
          rehearsal.frames = REHEARSE_FRAMES;
          rehearseFlight(key, { x: -20 * frame.size.width, y: 0, width: 100, height: 100 });
        }
      }
    }
    const debugEl = debugElRef?.current;
    if (debugEl) {
      debugEl.textContent =
        `pos    x:${s.basePos.x.toFixed(0).padStart(7)}  y:${s.basePos.y.toFixed(0).padStart(7)}\n` +
        `vel.z  ${s.velocity.z.toFixed(3).padStart(8)}  zoom:${isZooming ? "Y" : "N"}\n` +
        `cumScroll  ${newCumScroll.toFixed(1)}`;
    }

  });

  React.useEffect(() => {
    const s = state.current;
    s.basePos = { x: camera.position.x, y: camera.position.y, z: INITIAL_CAMERA_Z };
  }, [camera]);

  return (
    <>
      {placed.map((run) => (
        <MediaPlane
          key={run.key}
          run={run}
          composer={composer}
          position={new THREE.Vector3(run.x, run.y, INITIAL_CAMERA_Z - run.depth)}
          scale={sizeOf(run)}
          mediaPool={media}
          cameraGridRef={cameraGridRef}
          registryRef={planeRegistryRef}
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

/** Less than this much, in gallery units, sizes and strength alike, nobody sees: a fiftieth of a pixel at most. */
const UNSEEN_CHANGE = 0.0015;
/**
 * Draws the gallery, and only when something in it changed since it was last
 * drawn (26 Dec): resting, it drew the same picture 120 times a second, which
 * kept a laptop's graphics chip and a phone's battery busy for nothing. What's
 * compared is all that shows: the camera, the window, the colours, and each
 * image's place, size, strength and picture. The canvas keeps its last drawing.
 */
function DrawsWhatChanged() {
  const drawn = React.useRef<number[]>([]);
  // Back from another tab or app it's drawn once whatever it holds: a phone may have let go of the canvas meanwhile.
  React.useEffect(() => {
    const again = () => {
      drawn.current = [];
    };
    document.addEventListener("visibilitychange", again);
    window.addEventListener("pageshow", again);
    return () => {
      document.removeEventListener("visibilitychange", again);
      window.removeEventListener("pageshow", again);
    };
  }, []);
  useFrame(({ gl, scene, camera, size, viewport }) => {
    const cam = camera as THREE.PerspectiveCamera;
    const ground = scene.background instanceof THREE.Color ? scene.background.getHex() : 0;
    const now = [cam.position.x, cam.position.y, cam.position.z, cam.fov, cam.aspect, size.width, size.height, viewport.dpr, ground];
    now.push(pictureArrivals());
    let moving = false;
    scene.traverseVisible((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      const { map, opacity } = mesh.material as THREE.MeshBasicMaterial;
      // A video says when it has a new frame (its texture's version), 24 or 30 a
      // second; where the browser can't tell, every frame may be one.
      const video = (map as THREE.VideoTexture | null)?.isVideoTexture ? (map?.image as HTMLVideoElement) : null;
      if (video && !("requestVideoFrameCallback" in video)) moving = true;
      const at = mesh.parent ?? mesh;
      now.push(at.position.x + mesh.position.x, at.position.y + mesh.position.y, at.position.z + mesh.position.z);
      now.push(mesh.scale.x, mesh.scale.y, opacity, map?.id ?? 0, map?.version ?? 0, mesh.renderOrder, mesh.id);
    });
    const was = drawn.current;
    if (!moving && now.length === was.length && now.every((v, i) => Math.abs(v - was[i]) < UNSEEN_CHANGE)) return;
    drawn.current = now;
    gl.render(scene, camera);
  }, 1);
  return null;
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
  cameraFov = 60,
  cameraNear = 1,
  // Past the fog, or images would pop in where the camera stops seeing.
  cameraFar = fogOf(COME).far + 40,
  fogNear = fogOf(COME).near,
  fogFar = fogOf(COME).far,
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
  // ~350px at most is ~700 pixels, from a 600px texture
  // (texture-manager.ts).
  // A computer draws at its screen's own 2 too since 23 Dec (1.5 before: every
  // photo a little soft on a retina screen), unless it can't keep up (keepsUp).
  const [slow, setSlow] = React.useState(false);
  const dpr = Math.min(window.devicePixelRatio || 1, isTouchDevice || !slow ? 2 : 1.5);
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
          <DrawsWhatChanged />
          <AdaptiveFov baseFov={cameraFov} />
          {!isTouchDevice && !slow && <KeepsUp onSlow={() => setSlow(true)} />}
          <SceneController
            media={media}
            onMediaClick={onMediaClick}
            debugElRef={showDebug ? debugElRef : undefined}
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
      </div>
    </KeyboardControls>
  );
}
