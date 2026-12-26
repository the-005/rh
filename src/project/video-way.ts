/**
 * On trial (the owner, 26 Dec): two ways for a clicked video to go to its
 * project page and back. Read once, as the page opens.
 *
 * a, without a switch or with `?video=a`: the picture you click stands still,
 *    flies and lands as it was, and the film goes on from that moment as soon
 *    as it has landed ("maybe it feels better that it freezes then flies
 *    through transition and then it plays again once landed"). Closing, the
 *    frame on screen flies home, and there the loop goes on.
 * b, `?video=b`: it never stops. The loop plays on as it flies and lands, and
 *    the film takes over at the same moment; closing, the film plays on as it
 *    flies home, and there the loop takes over.
 */
export const STANDS_STILL = new URLSearchParams(window.location.search).get("video") !== "b";
