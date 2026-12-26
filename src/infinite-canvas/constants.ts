import { AS_BEFORE, FEEL, TRY_SPEED } from "./feel";

/** One cell of the lattice the images sit in, two in each of its three layers. 160 until 23 Dec: a sixth more
 *  images since, so there are always enough on the way to come into sight one after another (spacing.ts). */
export const CHUNK_SIZE = AS_BEFORE ? 160 : 148;
export const RENDER_DISTANCE = 2;
export const CHUNK_FADE_MARGIN = 1;
export const MAX_VELOCITY = 3.2;
export const NEAR_FADE_END = 70;
/**
 * An image right at the camera (23 Dec): fully there from this deep, gone at
 * NEAR_GONE, about as tall as the window, easing between. It used to thin out
 * all the way to the camera (70 to 0), so one could hang there four windows
 * tall and barely visible, tinting half the page.
 */
export const NEAR_FULL = 80;
export const NEAR_GONE = 30;
/** One coming the other way, from behind the camera, is there from this deep, and gone at ARRIVE_GONE: out of nowhere it was
 *  three quarters of the window tall while still see-through. Those flying at you still grow as they did. */
export const ARRIVE_FULL = 125;
export const ARRIVE_GONE = 52;
/** However fast it goes by, it takes at least about this long to go: at full speed it starts at 115. */
export const NEAR_PASS_MS = 180;
/** …the speed for that eased over about this long: taken as it is, images close by dropped as a scroll began. */
export const PACE_EASE_MS = 200;
/** Coming to rest (slower than this through depth, in units a millisecond), one caught in between goes all the way: gone, or fully there… */
export const REST_SPEED = 0.05;
/** …over about this long… */
export const REST_SETTLE_MS = 180;
/** …and back to its depth's strength about this long once the gallery moves. */
export const REST_LEAVE_MS = 90;
/** Images ease to their strength over about this long (a tenth of the way each frame at 120Hz, as it was)… */
export const FADE_MS = 79;
/** …and over this as they come from the camera's side, which at full speed they'd cross in a tenth of a second. */
export const FADE_IN_NEAR_MS = 130;
/** A picture that arrives after its image is already in view fades in over this long, not in a blink. */
export const FADE_IN_LATE_MS = 500;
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

// The wheel and the trackpad (wheel.ts; 23 Dec). Chosen by trying thousands of
// settings against three swipes, gentle, normal and hard, then by the owner's
// hand (24 Dec): it floats. A gentle swipe's top speed is under half a hard
// one's (it was 91%), the gallery has moved about 10 units 0.1s into a normal
// one (5), and it glides on for 0.7 to 1.1s after one ends. `?feel=quick`
// pushes harder and settles sooner: 16 units, and 0.4 to 0.7s. A finger on a
// phone doesn't come through here: it has its own glide (TOUCH_*).
const QUICK = FEEL === "quick";
/** The speed the hardest flick tends to, in depth units a millisecond (a hard one reaches 0.47; the old limit was 0.384). */
export const WHEEL_TOP = 0.522;
/** How the speed grows with the fingers' pace (pixels a millisecond): WHEEL_TOP × (pace ÷ (pace + WHEEL_HALF)) to the power WHEEL_CURVE. */
export const WHEEL_HALF = 3.15;
export const WHEEL_CURVE = 0.486;
/** The pace is the pixels of the last this many milliseconds, over the time they took… */
export const WHEEL_WINDOW_MS = 25;
/** …evened out over about this long. */
export const WHEEL_HAND_MS = QUICK ? 18 : 45;
/** The gallery picks up speed by at most this much a millisecond, a steady push: 0 to 0.4 in 0.1s. */
export const WHEEL_PUSH = QUICK ? 0.0039 : 0.0024;
/** …easing in over about this long as it gets there. */
export const WHEEL_NEAR_MS = QUICK ? 23 : 45;
/** As the fingers slow or lift, its speed falls away over about this long. */
export const WHEEL_GLIDE_MS = QUICK ? 400 : 560;
/** …and a little more each millisecond, so it comes to rest instead of creeping. */
export const WHEEL_SETTLE = QUICK ? 0.000085 : 0.00006;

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
// slows down, over about as long as an iPhone list does. Fingers that
// stop before lifting stop it, and a touch catches it mid-glide. Then "it
// feels too fast" and stuttered: depth now moves less per pixel, never
// goes faster than a top speed (TOUCH_DEPTH_MAX), and the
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
/** The fastest it goes through depth while touched, in units per millisecond.
 *  Until 24 Dec it was 0.19, which everything above a gentle swipe ran into: a
 *  hard flick went 220 units where a laptop's goes 616 ("with finger swipe, it
 *  can glide farther", the owner). 0.35 went farthest but "feels maybe too
 *  fast"; 0.26 was "moving kind of slow, even though I'm swiping kind of hard",
 *  and 0.3 "feels better" (25 Dec, all on their iPhone). */
export const TOUCH_DEPTH_MAX = AS_BEFORE ? MAX_VELOCITY / (1000 / 60) : TRY_SPEED || 0.3;
/** Sideways, what's above this as the fingers lift falls away first (TOUCH_GLIDE_SHED_MS). */
export const TOUCH_PAN_CALM = MAX_VELOCITY / (1000 / 60);
/** A finger that catches a glide through depth doesn't cut it: what speed it
 *  has runs out over about three times this, still under the finger. Cut
 *  outright, a flick on top of a flick stood still for two frames, until the
 *  new one had passed TOUCH_AXIS_LOCK_PX, and hard flicking stuttered. */
export const TOUCH_CATCH_MS = 25;
/** How far a finger moves before its swipe counts as depth or pan. */
export const TOUCH_AXIS_LOCK_PX = 8;
/** After the fingers lift, their speed carries the gallery on through depth
 *  about as far as it goes in this long at that speed. It was 333 until 24 Dec:
 *  "the glide when I lift my finger stops too soon. It's not the same as
 *  desktop. Desktop feels smooth and floaty now" (the owner). After the fingers
 *  leave a trackpad the gallery takes 1.4s to rest from a gentle swipe, 2 from a
 *  normal one and 2.5 from a hard one (macOS runs the swipe out for about a
 *  second, and it floats on from there); a phone took 0.6 to 0.9. Now it takes
 *  as long, along the same curve (glideShare). */
export const TOUCH_GLIDE_REACH_MS = AS_BEFORE ? 333 : 720;
/** …and it comes to rest in at most this long. It starts at the speed the
 *  gallery has, so never above TOUCH_DEPTH_MAX, and a fling doesn't race
 *  through every image (0.8 units a millisecond, the first glide's top speed,
 *  felt too fast). */
export const TOUCH_GLIDE_MAX_MS = AS_BEFORE ? 1000 : 2500;
/** The same sideways, where a pan already takes as long as a drag on a laptop
 *  does, and went too far for the owner once (TOUCH_GLIDE_SHED_MS). */
export const TOUCH_PAN_REACH_MS = 333;
export const TOUCH_PAN_MAX_MS = 1000;
/** …and takes at least this long, so even a short one eases out. */
export const TOUCH_GLIDE_MIN_MS = 120;
/** Sideways the gallery goes as fast as the fingers (it follows them), so a
 *  pan can be well above TOUCH_PAN_CALM when they lift. Whatever is
 *  above it falls away over this long, starting at once and settling gently,
 *  and the rest glides out as depth does. Carried on at its own speed, a
 *  fast pan flew off: "the side way pan glides too fast now" (the owner,
 *  8 Nov, after 1500px/s went 220 units instead of ~85). */
export const TOUCH_GLIDE_SHED_MS = 200;
/** The fingers' speed is read over their last this many milliseconds… */
export const TOUCH_FLING_WINDOW_MS = 80;
/** …unless they had been still for this long before lifting: then it's none. */
export const TOUCH_FLING_STALE_MS = 50;
