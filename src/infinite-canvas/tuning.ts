import { DEPTH_FADE_START, NEAR_FADE_END, NEAR_FULL } from "./constants";
import { AS_BEFORE } from "./feel";

export type TuningValues = {
  itemsPerChunk: number;
  minSize: number;
  maxSize: number;
  depthFadeNear: number;
  depthFadeStart: number;
  depthFadeEnd: number;
  zSpread: number;
};

export const tuning: TuningValues = {
  itemsPerChunk: 2,
  minSize: 22,
  maxSize: 30,
  depthFadeNear: AS_BEFORE ? NEAR_FADE_END : NEAR_FULL,
  depthFadeStart: DEPTH_FADE_START,
  depthFadeEnd: 900,
  zSpread: 900,
};
