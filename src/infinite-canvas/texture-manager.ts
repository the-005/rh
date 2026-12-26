import * as THREE from "three";
import { isGalleryAway, whenImagesMayLoad } from "~/src/splash/hold";
import type { MediaItem } from "./types";

// Getting images to the GPU without stalling a frame (the owner, 7 Nov: the
// gallery stuttered on a phone). Each image is decoded off the main thread as
// soon as it arrives, then waits in `ready` until the frame loop sends it to
// the GPU (uploadTextures): a few per frame, for at most UPLOAD_BUDGET_MS, so
// several arriving together, as they do when scrolling fast, don't all land on
// one frame.
const UPLOAD_BUDGET_MS = 4;
// On a computer each image goes up in this many strips across it, one strip a
// frame, and shows once the last is in (20 Dec). Sent whole, a 1000px image
// cost the browser's GPU process 2–8ms in the frame it went up in (61 of the 62
// long GPU stretches while scrolling followed one), a dropped frame at 120Hz,
// though the page itself spent next to nothing on it; a quarter costs ~0.1ms.
const STRIPS = 4;

// Phones draw each image at most this many pixels on its long side, from the
// same 1000px copy: on a phone no image in the gallery is ever shown above
// about 250px, and the full copies came to about 1 GB of GPU memory for the
// 245 images, which a phone can't hold comfortably. Tablets and computers keep
// the full copy.
// The composer's images stand up to 42% of a phone's height, some 350px (24 Dec).
const PHONE_TEXTURE_PX = 600;
const PHONE =
  (window.matchMedia?.("(pointer: coarse)").matches ?? false) && Math.min(window.screen.width, window.screen.height) < 600;

/** The larger copies of images standing large, by the item they're of. */
const largeCopies = new WeakMap<MediaItem, MediaItem>();
const LARGE = "#large";
/** Whether images standing large take a larger copy: not on a phone, where fetching a second one in a swipe drops frames. */
export const TAKES_LARGE = !PHONE;
/**
 * The same image, for standing large (24 Dec): its 1500px copy. Only for those:
 * they're twice the memory, so they're let go again some time after they've left
 * (holdTexture).
 */
export const largeOf = (item: MediaItem): MediaItem => {
  let large = largeCopies.get(item);
  if (!large) {
    large = { ...item, canvasUrl: `${item.midUrl}${LARGE}` };
    largeCopies.set(item, large);
  }
  return large;
};
/** Large copies on the GPU that no image carries any more, the oldest first; beyond this many they're freed. */
const resting: string[] = [];
const KEEP_LARGE = 10;
const carried = new Map<string, number>();
/** An image takes this one up; what it returns, called as it leaves, lets it go. */
export const holdTexture = (item: MediaItem) => {
  const key = item.canvasUrl;
  if (!key.endsWith(LARGE)) return () => {};
  carried.set(key, (carried.get(key) ?? 0) + 1);
  const at = resting.indexOf(key);
  if (at >= 0) resting.splice(at, 1);
  return () => {
    const left = (carried.get(key) ?? 1) - 1;
    if (left > 0) {
      carried.set(key, left);
      return;
    }
    carried.delete(key);
    resting.push(key);
    while (resting.length > KEEP_LARGE) {
      const old = resting.shift() as string;
      const texture = textureCache.get(old);
      // Still on its way in: it's freed the next time round.
      if (texture && !isTextureLoaded(texture)) {
        resting.push(old);
        break;
      }
      textureCache.delete(old);
      texture?.dispose();
    }
  };
};

type Source = HTMLImageElement | HTMLCanvasElement | ImageBitmap;

const textureCache = new Map<string, THREE.Texture>();
/** What each texture is of, to fetch it again (reloadTextures). */
const itemOf = new WeakMap<THREE.Texture, MediaItem>();
const loadCallbacks = new Map<string, Set<(tex: THREE.Texture) => void>>();
const loader = new THREE.ImageLoader();
const ready: { key: string; texture: THREE.Texture; image: Source; bitmap?: boolean }[] = [];
/** A computer's images waiting to go up, cut in strips; `next` is the strip the next frame sends. */
const striping: {
  key: string;
  texture: THREE.Texture;
  width: number;
  height: number;
  rows: number;
  strips: ImageBitmap[];
  next: number;
}[] = [];

/** Goes up as a picture reaches the graphics chip: what's drawn with it has to be drawn again (scene.tsx, DrawsWhatChanged). */
let arrivals = 0;
export const pictureArrivals = () => arrivals;

const isTextureLoaded = (tex: THREE.Texture) => tex.userData.uploaded === true;

// The size a phone draws an image at: PHONE_TEXTURE_PX on its long side, never enlarged.
const phoneSize = (item: MediaItem) => {
  const long = Math.max(item.width, item.height);
  const scale = Math.min(PHONE_TEXTURE_PX, long) / long;
  return { width: Math.max(1, Math.round(item.width * scale)), height: Math.max(1, Math.round(item.height * scale)) };
};

// The file is decoded off the main thread into a bitmap (createImageBitmap
// from the downloaded file), on a phone straight to that size, and sent to the
// GPU as it is. On a phone, shrinking it in a canvas from the loaded image, as
// it was, decoded it again on the main thread inside a frame, ~7ms each with
// the CPU slowed to a phone's, and copying a bitmap into a canvas cost ~9ms
// more: the dropped frames in the flight into a project (the owner, 7 Nov: "a
// slight jitteriness during the movement from gallery to project"). On a
// computer the loaded <img> itself went up, 3–4ms each and up to 12ms in the
// frame (a bitmap: ~0.4ms), most of a 120Hz frame, so images arriving as you
// scroll dropped frames (20 Dec, "doesn't feel smooth anymore"). A bitmap
// goes up as stored, top row first, whatever flipY says (browsers differ on
// that), so it's uploaded unflipped and turned the right way up by the
// texture's own coordinates (uploadTextures). Checked in Chrome and WebKit
// (Safari 26.4): the size asked for, the right way up. No colour conversion:
// the copies are sRGB (scripts/media.ts), as the canvas draws them.
const loadBitmap = async (src: string, item: MediaItem): Promise<ImageBitmap> => {
  const response = await fetch(src);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const blob = await response.blob();
  if (!PHONE) return createImageBitmap(blob, { colorSpaceConversion: "none" });
  const { width, height } = phoneSize(item);
  return createImageBitmap(blob, {
    resizeWidth: width,
    resizeHeight: height,
    resizeQuality: "high",
    colorSpaceConversion: "none",
  });
};

// Where createImageBitmap is missing (iPhones before iOS 15): the image
// shrunk in a canvas as it arrives, on the main thread but outside a frame.
const shrink = (image: HTMLImageElement, item: MediaItem): Source => {
  const { width, height } = phoneSize(item);
  if (width >= image.naturalWidth) return image;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return image;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, 0, 0, width, height);
  return canvas;
};

// Downloads, the ones on screen first (20 Dec, Lighthouse). The gallery asks
// for every plane's image as the plane mounts, ~170 at once on a first visit
// (7MB), half of them for planes nobody can see yet: fogged far off, or in the
// ring kept ready for a pan. Sharing one connection, the few on screen waited
// on all of them. Now MAX_LOADS download at a time: first the ones a plane on
// screen is waiting for (wantNow, from MediaPlane), then the rest, so a pan
// still finds them ready. Under the intro splash none start until the video
// plays (src/splash/hold.ts).
const MAX_LOADS = 8;
/** On a fast connection (an image in under FAST_MS), this many: at 8 the last
 *  images were still arriving, each costing a phone a little work, seconds into
 *  the visit, after 170 at once had long finished. */
const FAST_LOADS = 24;
const FAST_MS = 150;
/** How long images have been taking, downloaded and decoded (a running average). */
let loadMs = 400;
/** While another page is the view (src/splash/hold.ts), this many. */
const AWAY_LOADS = 2;
type Queued = {
  key: string;
  src: string;
  item: MediaItem;
  texture: THREE.Texture;
  now: boolean;
  soon: boolean;
  since: number;
  at: number;
};
/** While the gallery moves, this many at a time of those nobody is waiting for on screen: their
 *  arrivals cost the frames they land in. */
const MOVING_LOADS = 2;
let galleryMoves = false;
/** Decoded images waiting for the GPU beyond this, no more start: a computer's are ~4MB each. */
const MAX_WAITING = 16;
const queued = new Map<string, Queued>();
let loading = 0;
/** Frames run, so a plane mounted this frame has a frame to say it's on screen. */
let frame = 0;
let mayLoad = false;
whenImagesMayLoad(() => {
  mayLoad = true;
  pump();
});
// The frame loop pumps every frame; this keeps the downloads going while the
// canvas is stopped under another page (view-shrink.ts), a couple at a time.
setInterval(() => pump(), 250);

/** Pictures that didn't come, and how often they've been asked for in vain. Each is asked for again: after this long, then
 *  after twice, three times as long, this many times; and all of them as the connection comes back. */
const lost = new Map<string, { q: Queued; tries: number }>();
const TRY_AGAIN_MS = 2000;
const TRIES = 8;
const askAgain = (key: string) => {
  const it = lost.get(key);
  // Let go of meanwhile (a large copy), or on its way already.
  if (!it || textureCache.get(key) !== it.q.texture || queued.has(key)) return;
  queued.set(key, { ...it.q, now: false, soon: true, since: frame, at: performance.now() });
};
const didNotCome = (q: Queued, err: unknown) => {
  console.error("Texture load failed:", q.key, err);
  const tries = (lost.get(q.key)?.tries ?? 0) + 1;
  lost.set(q.key, { q, tries });
  if (tries <= TRIES) setTimeout(() => askAgain(q.key), TRY_AGAIN_MS * tries);
};
window.addEventListener("online", () => {
  for (const [key, it] of lost) {
    it.tries = 0;
    askAgain(key);
  }
});
/** Whether this image was asked for and didn't come: another takes its place in the gallery meanwhile (composer.ts, standIns). */
export const isLost = (item: MediaItem) => lost.has(item.canvasUrl);

/** Whether this image is on the GPU, ready to show. */
export const isLoaded = (item: MediaItem) => textureCache.get(item.canvasUrl)?.userData.uploaded === true;

/** A plane on screen (or flying home with a closing project's image) is waiting for this one: it goes next. */
export const wantNow = (item: MediaItem) => {
  unhurried.delete(item.canvasUrl);
  const q = queued.get(item.canvasUrl);
  if (q) q.now = true;
};
/** An image out of sight comes back with this one next: it goes after the ones on screen, before the rest. */
export const wantSoon = (item: MediaItem) => {
  const q = queued.get(item.canvasUrl);
  if (q) q.soon = true;
};

function pump() {
  while (mayLoad && loading < (isGalleryAway() ? AWAY_LOADS : loadMs < FAST_MS ? FAST_LOADS : MAX_LOADS) && queued.size) {
    let next: Queued | undefined;
    for (const q of queued.values()) {
      if (q.now) {
        next = q;
        break;
      }
      if (q.soon) next ??= q;
    }
    if (!next)
      // Once each plane has had a frame to say it's on screen (or a moment, with the canvas stopped).
      for (const q of queued.values())
        if (q.since < frame - 1 || performance.now() - q.at > 250) {
          next = q;
          break;
        }
    if (!next) return;
    // One a plane on screen waits for doesn't stand in line behind the stock.
    if (ready.length + striping.length >= (next.now ? 2 : 1) * MAX_WAITING) return;
    if (galleryMoves && !next.now && loading >= MOVING_LOADS) return;
    queued.delete(next.key);
    loading++;
    load(next).finally(() => {
      loading--;
      pump();
    });
  }
}

// Downloads and decodes one image, then leaves it for uploadTextures.
const load = (q: Queued): Promise<void> => {
  const { key, src, item, texture } = q;
  const started = performance.now();
  if (typeof createImageBitmap === "function")
    return loadBitmap(src, item)
      .then((image) => {
        loadMs = loadMs * 0.7 + (performance.now() - started) * 0.3;
        if (PHONE) ready.push({ key, texture, image, bitmap: true });
        else return cut(key, texture, image);
      })
      .catch((err) => didNotCome(q, err));
  return new Promise((resolve) => {
    loader.load(
      src,
      (image) => {
        // Decoded now, off the main thread, so sending it to the GPU later
        // doesn't decode it in the middle of a frame.
        image
          .decode()
          .catch(() => {})
          .then(() => ready.push({ key, texture, image: PHONE ? shrink(image, item) : image }))
          .then(() => resolve());
      },
      undefined,
      (err) => {
        didNotCome(q, err);
        resolve();
      }
    );
  });
};

// Manifest URLs are relative — resolve from the site root, not the current
// route, or every texture 404s when the app is entered via /project/x.
const srcOf = (key: string) => (key.startsWith("/") || key.includes("://") ? key : `/${key}`);

export const getTexture = (item: MediaItem, onLoad?: (texture: THREE.Texture) => void): THREE.Texture => {
  const key = item.canvasUrl;
  const existing = textureCache.get(key);

  if (existing) {
    if (onLoad) {
      if (isTextureLoaded(existing)) {
        onLoad(existing);
      } else {
        loadCallbacks.get(key)?.add(onLoad);
      }
    }
    return existing;
  }

  const callbacks = new Set<(tex: THREE.Texture) => void>();
  if (onLoad) callbacks.add(onLoad);
  loadCallbacks.set(key, callbacks);

  // The texture exists at once; its image arrives later, as with TextureLoader,
  // once its turn in the downloads comes (pump).
  const texture = new THREE.Texture();
  itemOf.set(texture, item);
  queued.set(key, { key, src: srcOf(key), item, texture, now: false, soon: false, since: frame, at: performance.now() });
  textureCache.set(key, texture);
  return texture;
};

// A computer's bitmap cut into STRIPS strips across (off the frame), then let
// go: the strips go up one a frame (uploadTextures) and are let go in turn.
const cut = async (key: string, texture: THREE.Texture, image: ImageBitmap) => {
  const { width, height } = image;
  const rows = Math.ceil(height / STRIPS);
  const strips = await Promise.all(
    Array.from({ length: Math.ceil(height / rows) }, (_, i) =>
      createImageBitmap(image, 0, i * rows, width, Math.min(rows, height - i * rows))
    )
  );
  image.close();
  striping.push({ key, texture, width, height, rows, strips, next: 0 });
};

// How every gallery texture is drawn. A bitmap went up top row first
// (loadBitmap), so it's read bottom to top.
const setUp = (texture: THREE.Texture, bitmap?: boolean) => {
  if (bitmap) {
    texture.flipY = false;
    texture.repeat.set(1, -1);
    texture.offset.set(0, 1);
  }
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.colorSpace = THREE.SRGBColorSpace;
};

// The texture is on the GPU: tell the planes waiting on it.
const done = (key: string, texture: THREE.Texture) => {
  texture.userData.uploaded = true;
  arrivals++;
  lost.delete(key);
  if (!key.endsWith(LARGE)) onGpu++;
  loadCallbacks.get(key)?.forEach((cb) => {
    try {
      cb(texture);
    } catch (err) {
      console.error(`Callback failed: ${JSON.stringify(err)}`);
    }
  });
  loadCallbacks.delete(key);
};

// The next strip of the first computer image waiting to go up.
const sendStrip = (renderer: THREE.WebGLRenderer) => {
  // One that's waited for goes before the stock, which can fill the line for two seconds of scrolling (25 Dec).
  if (striping[0].next === 0) {
    const first = striping.findIndex((job) => !unhurried.has(job.key));
    if (first > 0) striping.unshift(striping.splice(first, 1)[0]);
  }
  const job = striping[0];
  const { texture, strips } = job;
  if (job.next === 0) {
    // Its room on the GPU first, at full size with its mipmaps, and nothing
    // in it yet (dataReady false: three allocates without sending).
    texture.image = { width: job.width, height: job.height };
    setUp(texture, true);
    texture.source.dataReady = false;
    texture.needsUpdate = true;
    renderer.initTexture(texture);
  }
  // The strip straight into three's texture. Not renderer.copyTextureToTexture:
  // it reads five settings back from the GPU each time, and in Chrome each
  // read waits on the GPU process, up to 35ms a strip.
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const { __webglTexture } = renderer.properties.get(texture) as { __webglTexture: WebGLTexture };
  renderer.state.bindTexture(gl.TEXTURE_2D, __webglTexture);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  const strip = strips[job.next];
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, job.next * job.rows, gl.RGBA, gl.UNSIGNED_BYTE, strip);
  const last = job.next === strips.length - 1;
  // The mipmaps are made once, from the whole image, with the last strip.
  if (last) gl.generateMipmap(gl.TEXTURE_2D);
  renderer.state.unbindTexture();
  strip.close();
  job.next++;
  if (last) {
    striping.shift();
    done(job.key, texture);
  }
};

/**
 * The browser took the graphics chip's memory away and gave it back empty (a
 * laptop that slept, a driver that restarted). three.js sends its textures
 * again by itself, from the image each one keeps; a computer's went up in
 * strips and keep none (sendStrip), so they stayed blank until a reload. They
 * come from the browser's cache once more, the ones on screen first.
 */
export function reloadTextures() {
  arrivals++;
  for (let i = striping.length - 1; i >= 0; i--) {
    if (striping[i].next === 0) continue;
    for (const strip of striping[i].strips.slice(striping[i].next)) strip.close();
    striping.splice(i, 1);
  }
  const waiting = new Set([...striping, ...ready].map((job) => job.key));
  for (const [key, texture] of textureCache) {
    const item = itemOf.get(texture);
    if (!item || texture.source.dataReady || queued.has(key) || waiting.has(key)) continue;
    if (isTextureLoaded(texture) && !key.endsWith(LARGE)) onGpu--;
    texture.userData.uploaded = false;
    if (!loadCallbacks.has(key)) loadCallbacks.set(key, new Set());
    queued.set(key, { key, src: srcOf(key), item, texture, now: false, soon: true, since: frame, at: performance.now() });
  }
}

/** The gallery's pictures, for loading the ones no image has carried yet (fillStock). */
let pool: MediaItem[] = [];
export const setPool = (items: MediaItem[]) => {
  pool = items;
};
/** At rest this long, with nothing else to load, those come in one at a time… */
const FILL_AFTER_MS = 1500;
/** …this far apart, so a short visit doesn't download them all. */
const FILL_EVERY_MS = 300;
/** Those, which nobody waits for: on a computer they go up a strip a frame at rest too. */
const unhurried = new Set<string>();
let restingSince = 0;
let filled = 0;
/**
 * The composer's stock (24 Dec): as a visit starts, once its first view is in,
 * this many pictures more, from all projects. New images take those that are
 * there (composer.ts, draw): fetched as they were needed, in the middle of a
 * swipe, they cost a phone 10 dropped frames in nine seconds, up to 67ms long.
 * The lattice had about 170 fetched by then.
 */
const STOCK = 160;
/** How many are on the GPU. */
let onGpu = 0;
/** After the stock a phone fetches one at a time in the pauses between swipes: still for this long, this far apart. */
const PHONE_FILL_AFTER_MS = 220;
const PHONE_FILL_EVERY_MS = 120;
/** The pool in an order that jumps from project to project, and still passes by each picture. */
const inTurn = (n: number) => {
  const common = (a: number, b: number): number => (b ? common(b, a % b) : a);
  let jump = Math.max(1, Math.round(pool.length * 0.382));
  while (common(pool.length, jump) > 1) jump++;
  return pool[(n * jump) % pool.length];
};
function fillStock(moving: boolean) {
  const now = performance.now();
  if (moving || !restingSince) restingSince = now;
  if (!pool.length || !mayLoad || isGalleryAway()) return;
  if ((navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return;
  // The first view first.
  if (onGpu < 2) return;
  const next = () => {
    while (filled < pool.length && textureCache.has(inTurn(filled).canvasUrl)) filled++;
    if (filled >= pool.length) return false;
    const item = inTurn(filled++);
    unhurried.add(item.canvasUrl);
    getTexture(item);
    return true;
  };
  if (filled < STOCK) {
    while (queued.size < 6 && filled < STOCK && next());
    return;
  }
  if (loading || queued.size || ready.length || striping.length) return;
  if (now - restingSince < (PHONE ? PHONE_FILL_AFTER_MS : FILL_AFTER_MS)) return;
  next();
  restingSince = PHONE ? now - PHONE_FILL_AFTER_MS + PHONE_FILL_EVERY_MS : now - FILL_AFTER_MS + FILL_EVERY_MS;
}
/** Once a frame, from the frame loop: start the next downloads, and send what
 *  has arrived to the GPU. On a computer, one strip a frame while the gallery
 *  moves, where a dropped frame shows; a whole image's (STRIPS) while it rests
 *  or the intro splash covers it, where it doesn't. A strip a frame throughout
 *  filled it at 15 images a second at 60Hz: after the splash, a scroll moved
 *  into images that hadn't come yet, and the gallery stood half empty.
 *  Otherwise whole images, at least one and then as many as fit in
 *  UPLOAD_BUDGET_MS. */
export function uploadTextures(renderer: THREE.WebGLRenderer, moving: boolean) {
  frame++;
  galleryMoves = moving;
  fillStock(moving);
  pump();
  if (striping.length) {
    for (let n = moving || unhurried.has(striping[0].key) ? 1 : STRIPS; n > 0 && striping.length; n--) sendStrip(renderer);
    return;
  }
  // On a phone one image a frame while the gallery moves (23 Dec): the time this
  // takes here is the page's; several in one frame held up the graphics
  // process for 50 to 100ms, a stall in the middle of a swipe.
  const start = performance.now();
  for (
    let first = true;
    ready.length && (first || (!moving && performance.now() - start < UPLOAD_BUDGET_MS));
    first = false
  ) {
    // Nobody waits for the stock: it goes up between the swipes.
    const at = moving ? ready.findIndex((r) => !unhurried.has(r.key)) : 0;
    if (at < 0) return;
    const { key, texture, image, bitmap } = ready.splice(at, 1)[0];
    texture.image = image;
    setUp(texture, bitmap);
    texture.needsUpdate = true;
    renderer.initTexture(texture);
    done(key, texture);
  }
}
