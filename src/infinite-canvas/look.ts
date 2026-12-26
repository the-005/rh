/**
 * On trial (25 Dec): `?come=a`, `b` or `c`, three ways for images to come into
 * sight (come.ts), to compare; without it they come as they did. Read once, as
 * the page opens.
 */
import type { WAYS } from "./come";

const come = new URLSearchParams(window.location.search).get("come");
export const COME: keyof typeof WAYS | null = come === "a" || come === "b" || come === "c" ? come : null;
