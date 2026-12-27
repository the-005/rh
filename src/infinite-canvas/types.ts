export type MediaItem = {
  /** Full-size copy (3000px long side): the project page once it's settled. */
  url: string;
  /** Middle copy (1500px long side): the index, and the project page until it upgrades. */
  midUrl: string;
  /** Small copy (1000px long side) for the canvas, which holds every texture at once. */
  canvasUrl: string;
  width: number;
  height: number;
  project?: string;
  /** A video: the copies above are its loop's first frame; `video` is the video
   *  itself (compressed with HandBrake) and `preview` its looping preview, once
   *  one is made in the admin. */
  type?: "video";
  video?: string;
  preview?: string;
  /** The preview at the small copy's size, for where that one shows. */
  previewSmall?: string;
  /** The parts of the video its preview shows, in order, in seconds. */
  pieces?: { s: number; e: number }[];
};

export type InfiniteCanvasProps = {
  media: MediaItem[];
  onMediaClick?: (item: MediaItem, rect: { x: number; y: number; width: number; height: number }) => void;
  showFps?: boolean;
  showControls?: boolean;
  showDebug?: boolean;
  cameraFov?: number;
  cameraNear?: number;
  cameraFar?: number;
  fogNear?: number;
  fogFar?: number;
  backgroundColor?: string;
  fogColor?: string;
  splashSrc?: string;
  splashAspect?: number;
  onSplashReady?: () => void;
  /** The splash plane has left sight for good (scrolled away or behind the camera). */
  onSplashGone?: () => void;
};
