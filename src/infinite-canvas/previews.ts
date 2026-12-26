/**
 * Video previews in the gallery: a video's plane plays its looping preview
 * (the pieces cut in the admin's preview cutter, up to 10 s) instead of its
 * still, as decided with Ruben on 4 Oct ("in the gallery each video shows a
 * short loop, and the full version loads on click").
 *
 * Every frame, each visible plane that has a preview asks for it with a
 * priority (how visible and how close it is). Only the MAX_PLAYING most wanted
 * previews play, one <video> per preview however many planes show it; the
 * rest pause, and a preview nobody has wanted for a while lets its video go.
 * A plane shows the preview only once it's actually playing, so the still
 * never gives way to a blank or frozen frame.
 */

import * as THREE from "three";
import { VIDEO_WAY } from "~/src/project/video-way";

const MAX_PLAYING = 4;
// A preview not wanted for this long frees its video.
const RELEASE_MS = 8000;
// With no frames for this long (the canvas paused under a page), all pause.
const STALL_MS = 600;

type Entry = {
  video: HTMLVideoElement;
  texture: THREE.VideoTexture;
  playing: boolean;
  /** Its first frame (or, moved to another moment, that one) has come out of the video. */
  drawn: boolean;
  wanted: number;
  /** A project page has it, or it waits for its image to land (?video=a, b): nothing here starts, stops or frees it. */
  lent: boolean;
};

const entries = new Map<string, Entry>();
let requests = new Map<string, number>();
/** Previews that stand still for now but stay on screen (?video=a, b). */
let kept = new Set<string>();
// Planes drawing a preview this frame and last, for the diagnostic below.
let shownNow = 0;
let shownLast = 0;
let lastFrame = 0;
let watchdog = 0;

/** A plane wants its preview this frame, with how much it matters. */
export function wantPreview(url: string, priority: number) {
  requests.set(url, Math.max(priority, requests.get(url) ?? 0));
}

/** The preview's texture, once its video is playing; otherwise null. A
 *  plane that gets one is counted as showing it. With `held` one that stands
 *  still counts too, on the frame it's on. */
export function previewTexture(url: string, held = false): THREE.Texture | null {
  const entry = entries.get(url);
  if (!entry?.drawn || !(held || entry.playing)) return null;
  shownNow++;
  return entry.texture;
}

/** A plane shows its preview standing still: it isn't played, nor let go. */
export const keepPreview = (url: string) => void kept.add(url);

/** Its video, for the project page to go on with (or stand on), if it has a frame to show. */
export function lendPreview(url: string): HTMLVideoElement | null {
  const entry = entries.get(url);
  if (!entry?.drawn) return null;
  entry.lent = true;
  return entry.video;
}

/** Has the preview ready at `at` seconds, standing still until it's given back:
 *  an image is on its way home, and it goes on from there. */
export function readyPreview(url: string, at: number) {
  const entry = entries.get(url) ?? create(url);
  entry.lent = true;
  entry.drawn = false;
  const { video } = entry;
  video.pause();
  const move = () => {
    video.addEventListener("seeked", () => whenDrawn(entry), { once: true });
    video.currentTime = at;
  };
  if (video.readyState >= 1) move();
  else video.addEventListener("loadedmetadata", move, { once: true });
}

export function giveBackPreview(url: string) {
  const entry = entries.get(url);
  if (!entry?.lent) return;
  entry.lent = false;
  entry.wanted = performance.now();
  entry.video.className = "";
  entry.video.removeAttribute("style");
  // Out of the page a video stops by itself; the gallery starts it again.
  entry.video.remove();
}

/** The picture a video goes home as (?video=a, b): the frame it was closed on, or the film itself, still playing. */
export function pictureTexture(picture: HTMLCanvasElement | HTMLVideoElement): THREE.Texture {
  const texture = picture instanceof HTMLVideoElement ? videoTexture(picture) : new THREE.CanvasTexture(picture);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

// A read-only look at what's playing, for checking the gallery from the
// browser console (`rhPreviews()`): which previews have a video, whether it's
// playing and where, and how many planes drew one last frame.
(window as unknown as { rhPreviews: () => unknown }).rhPreviews = () => ({
  planes: shownLast,
  videos: [...entries].map(([url, e]) => ({ url, playing: e.playing, time: Number(e.video.currentTime.toFixed(2)) })),
});

function videoTexture(video: HTMLVideoElement) {
  const texture = new THREE.VideoTexture(video);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  return texture;
}

// "playing" says it runs, not that a frame has come out: drawn before one has,
// the image was black for a frame or two.
function whenDrawn(entry: Entry) {
  const drawn = () => {
    entry.texture.needsUpdate = true;
    entry.drawn = true;
  };
  if ("requestVideoFrameCallback" in entry.video && entry.video.readyState < 2) entry.video.requestVideoFrameCallback(drawn);
  else drawn();
}

function create(url: string): Entry {
  const video = document.createElement("video");
  video.muted = true;
  video.loop = true;
  video.playsInline = true;
  video.preload = "auto";
  video.src = url.startsWith("/") ? url : `/${url}`;
  const texture = videoTexture(video);
  const entry: Entry = { video, texture, playing: false, drawn: false, wanted: performance.now(), lent: false };
  video.addEventListener("playing", () => {
    entry.playing = true;
    if (!entry.drawn && !entry.lent) whenDrawn(entry);
  });
  video.addEventListener("pause", () => {
    entry.playing = false;
  });
  entries.set(url, entry);
  if (!watchdog) {
    watchdog = window.setInterval(() => {
      if (performance.now() - lastFrame > STALL_MS) for (const e of entries.values()) if (!e.lent) e.video.pause();
    }, 300);
  }
  return entry;
}

function release(url: string, entry: Entry) {
  entry.video.pause();
  entry.video.removeAttribute("src");
  entry.video.load();
  entry.texture.dispose();
  entries.delete(url);
}

/** Once a frame, before the planes: play the most wanted, pause the rest. */
export function decidePreviews(now: number) {
  // The time the gallery was covered doesn't count: they go on where they were.
  if (VIDEO_WAY && now - lastFrame > STALL_MS) for (const entry of entries.values()) entry.wanted += now - lastFrame;
  lastFrame = now;
  shownLast = shownNow;
  shownNow = 0;
  const chosen = new Set(
    [...requests]
      .sort((a, b) => b[1] - a[1])
      .slice(0, MAX_PLAYING)
      .map(([url]) => url)
  );
  requests = new Map();
  for (const url of chosen) {
    const entry = entries.get(url) ?? create(url);
    entry.wanted = now;
    if (entry.video.paused && !entry.lent) entry.video.play().catch(() => {});
  }
  for (const [url, entry] of entries) {
    if (chosen.has(url) || entry.lent) continue;
    if (kept.has(url)) entry.wanted = now;
    if (!entry.video.paused) entry.video.pause();
    if (now - entry.wanted > RELEASE_MS) release(url, entry);
  }
  kept = new Set();
}
