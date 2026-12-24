import { run } from "~/src/utils";

export const CHUNK_SIZE = 160;
export const RENDER_DISTANCE = 2;
export const CHUNK_FADE_MARGIN = 1;
export const MAX_VELOCITY = 3.2;
export const NEAR_FADE_END = 70;
export const DEPTH_FADE_START = 340;
export const DEPTH_FADE_END = 520;
export const INVIS_THRESHOLD = 0.01;
export const KEYBOARD_SPEED = 0.18;
export const VELOCITY_LERP = 0.08;
export const VELOCITY_DECAY = 0.96;
/**
 * The wheel's, the drag's and the keys' motion (the values above) is per frame
 * of this length: a frame of the owner's 120Hz laptop, where it was tuned. Each
 * frame moves as many of these as it lasted (SceneController), so a frame the
 * browser drops moves the gallery twice as far instead of holding it still and
 * losing the distance, and a 60Hz screen moves it as fast as the laptop does.
 * Until 20 Dec it moved one step a frame, however long the frame: at 120Hz
 * Chrome drops a frame or two a second even on an empty page, and each one was
 * a stutter (the owner: "doesn't feel smooth anymore").
 */
export const MOTION_FRAME_MS = 1000 / 120;
/**
 * On trial (21 Dec), with `?wheel=direct`: the wheel moves the gallery through
 * depth as the fingers move on the trackpad, and the trackpad's own glide after
 * they lift carries it on, with no easing of the site's own on top (the owner:
 * the easing "ends up making it feel judder"). On a trackpad the eased wheel
 * above barely moves in a swipe's first 50ms, is fastest 250–450ms after the
 * fingers lift, and moves on for about a second after the trackpad's glide has
 * stopped. Depth units per pixel: the eased wheel's own (0.012 a pixel, passed
 * on five times by ×0.8 a frame, into a speed that keeps 96% a frame), so a
 * scroll under the top speed goes as far as it did. Above MAX_VELOCITY a frame
 * the rest is dropped, as the eased wheel's clamp drops it.
 */
export const WHEEL_DEPTH_PER_PX = (0.012 * 5) / (1 - VELOCITY_DECAY);
/** The wheel's moves reach the gallery over about this long, as touch's do (TOUCH_SMOOTH_MS):
 *  wheel events don't arrive in step with frames. */
export const WHEEL_SMOOTH_MS = 40;
export const INITIAL_CAMERA_Z = 50;
/** How far the camera leans toward the cursor (mouse parallax), in world units at a screen edge. */
export const PARALLAX_AMOUNT = 8;

// Touch (the owner, 7 Nov, starting the phone version): one finger swiping up
// or down moves through depth, as a scroll wheel does; sideways it pans. Which
// it is gets decided once the finger has moved TOUCH_AXIS_LOCK_PX. Two fingers
// pan in any direction, and pinching moves through depth too.
//
// It steers directly, as an iPhone list does (the owner, the same day: "it
// reacts too slow"): while fingers are down the gallery moves with them, with
// none of the wheel's lag; when they lift it glides on at their speed and
// slows down, settling a little sooner than an iPhone list does. Fingers that
// stop before lifting stop it, and a touch catches it mid-glide. Then "it
// feels too fast" and stuttered: depth now moves less per pixel, never
// goes faster than the wheel's top speed (MAX_VELOCITY a frame), and the
// fingers' moves are spread over TOUCH_SMOOTH_MS, since touch events don't
// arrive in step with frames (some frames got none, some two: the stutter).
// Then a swipe would "move nicely before coming in to a full stop with some
// drag": almost every swipe asks for more than that top speed, so the
// gallery fell behind the finger, paid the rest out at full speed after the
// lift, and only then let the glide in, which had been slowing unused all
// along; the speed halved in a few frames and crept on for a second and a
// half. Now the lift starts one curve, from the speed the gallery has to
// rest (releaseGlide in scene.tsx).
/** Depth units per pixel a finger swipes up or down. */
export const TOUCH_DEPTH_PER_PX = 0.35;
/** Gallery units per pixel a finger pans (about one to one for images at middle depth). */
export const TOUCH_PAN_PER_PX = 0.4;
/** Depth units per pixel two fingers pinch. */
export const TOUCH_PINCH_PER_PX = 0.35;
/** The fingers' moves reach the gallery over about this long (an exponential
 *  follow over a couple of frames, so it still answers at once). */
export const TOUCH_SMOOTH_MS = 40;
/** The fastest it goes through depth while touched, in units per millisecond:
 *  the wheel's top speed at 60 frames a second, which the phone was tuned on
 *  (half the wheel's since it's timed by MOTION_FRAME_MS). A faster swipe still
 *  goes as far, just spread out. */
export const TOUCH_DEPTH_MAX = MAX_VELOCITY / (1000 / 60);
/** How far a finger moves before its swipe counts as depth or pan. */
export const TOUCH_AXIS_LOCK_PX = 8;
/** After the fingers lift, their speed carries the gallery on about as far as
 *  it goes in this long at that speed: the reach of the glide before 7 Nov,
 *  which slowed ×0.997 a millisecond (UIScrollView's is 0.998). */
export const TOUCH_GLIDE_REACH_MS = 333;
/** The glide comes to rest in at most this long, about when the old one
 *  stopped; a swipe that asks to go further stops short. It starts at the
 *  speed the gallery has, so through depth never above the wheel's top
 *  speed, and a fling doesn't race through every image (0.8 units a
 *  millisecond, the first glide's top speed, felt too fast). */
export const TOUCH_GLIDE_MAX_MS = 1000;
/** …and takes at least this long, so even a short one eases out. */
export const TOUCH_GLIDE_MIN_MS = 120;
/** Sideways the gallery goes as fast as the fingers (it follows them), so a
 *  pan can be well above the wheel's top speed when they lift. Whatever is
 *  above it falls away over this long, starting at once and settling gently,
 *  and the rest glides out as depth does. Carried on at its own speed, a
 *  fast pan flew off: "the side way pan glides too fast now" (the owner,
 *  8 Nov, after 1500px/s went 220 units instead of ~85). */
export const TOUCH_GLIDE_SHED_MS = 200;
/** The fingers' speed is read over their last this many milliseconds… */
export const TOUCH_FLING_WINDOW_MS = 80;
/** …unless they had been still for this long before lifting: then it's none. */
export const TOUCH_FLING_STALE_MS = 50;

export type ChunkOffset = {
  dx: number;
  dy: number;
  dz: number;
  dist: number;
};

export const CHUNK_OFFSETS: ChunkOffset[] = run(() => {
  const maxDist = RENDER_DISTANCE + CHUNK_FADE_MARGIN;
  const offsets: ChunkOffset[] = [];
  for (let dx = -maxDist; dx <= maxDist; dx++) {
    for (let dy = -maxDist; dy <= maxDist; dy++) {
      for (let dz = -1; dz <= 1; dz++) {
        const dist = Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dz));
        if (dist > maxDist) continue;
        offsets.push({ dx, dy, dz, dist });
      }
    }
  }
  return offsets;
});
