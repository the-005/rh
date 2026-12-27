/**
 * site-data.ts — what the public site shows, built from storage: every
 * project switched on in the admin ("Show on the site"), in the admin's order,
 * with its images (and videos) in order and what it says about itself.
 *
 * Written to storage as site.json whenever something that changes it happens
 * (a save or a new order in the admin, a finished item in the processing), so
 * the site reads one small file when it loads (/api/site, worker/site.ts).
 *
 * The 11 projects brought in from the site keep pointing at the site's own
 * files (public/work/, served from Cloudflare's network as before), so they
 * load exactly as fast as they did. Everything uploaded through the admin comes
 * from storage, through the site's /media/ route.
 */

import { type Copies, keys, previewStatusId, type Piece, type Project, type Splash, type Status, shownOnSite } from "./shared.ts";

// One picture on the site: the shape src/infinite-canvas/types.ts calls a
// MediaItem. A video is its loop's first frame as a picture (for the gallery,
// the index and the strip's resting state), plus the video itself and, once one
// is made, its looping preview.
export type SiteMedia = {
  url: string;
  midUrl: string;
  canvasUrl: string;
  width: number;
  height: number;
  project: string;
  type?: "video";
  video?: string;
  preview?: string;
  previewSmall?: string;
  pieces?: Piece[];
};

export type SiteInfo = { name?: string; kind?: string; year?: string; credits?: { role: string; name: string }[] };

// `splash` is the splash video set in the admin; without one the site plays its own.
export type SiteData = { media: SiteMedia[]; info: Record<string, SiteInfo>; splash?: string; built: string };

export const SITE_KEY = "site.json";

const media = (key: string) => `media/${key}`;

async function read<T>(bucket: R2Bucket, key: string): Promise<T | null> {
  const object = await bucket.get(key);
  return object ? ((await object.json()) as T) : null;
}

const UPDATE_TRIES = 10;

/**
 * Reads a JSON file in storage, makes its next version and writes it, but only
 * if nothing else wrote the file in between (storage refuses the write when its
 * etag has moved); then it reads and makes it again. Two writers at once (the
 * admin and the processing, or two people) can't undo each other's change.
 * `make` returns what to write, or null to leave the file as it is. A file that
 * isn't there yet is written as it is: that only happens once.
 */
export async function updateJson<T>(
  bucket: R2Bucket,
  key: string,
  make: (current: T | null) => T | null | Promise<T | null>
): Promise<T | null> {
  for (let tries = 0; tries < UPDATE_TRIES; tries++) {
    const object = await bucket.get(key);
    const current = object ? ((await object.json()) as T) : null;
    const next = await make(current);
    if (next === null) return current;
    const options: R2PutOptions = { httpMetadata: { contentType: "application/json" } };
    if (object) options.onlyIf = { etagMatches: object.etag };
    if (await bucket.put(key, JSON.stringify(next), options)) return next;
  }
  throw new Error(`${key} kept changing while it was being written. Try again.`);
}

export async function buildSite(bucket: R2Bucket): Promise<SiteData> {
  const order = (await read<{ order: string[] }>(bucket, keys.index))?.order ?? [];
  const splash = (await read<Splash>(bucket, keys.splash))?.current?.video;
  const loaded = await Promise.all(
    order.map(async (id) => {
      const [project, status] = await Promise.all([
        read<Project>(bucket, keys.project(id)),
        read<Status>(bucket, keys.status(id)),
      ]);
      return { id, project, status: status ?? {} };
    })
  );
  const out: SiteMedia[] = [];
  const info: Record<string, SiteInfo> = {};
  for (const { id, project, status } of loaded) {
    if (!project || !shownOnSite(project)) continue;
    for (const item of project.items) {
      const state = status[item.id];
      if (item.type === "image") {
        if (item.copies) {
          // The site's own copy of a project brought in from it.
          out.push({
            url: `work/${id}/${item.file}`,
            midUrl: `work/${id}/1500/${item.file}`,
            canvasUrl: `work/${id}/canvas/${item.file}`,
            width: item.width ?? 0,
            height: item.height ?? 0,
            project: id,
          });
          continue;
        }
        const copies: Copies | undefined = state?.copies;
        if (state?.state !== "done" || !copies) continue;
        out.push({
          url: media(copies.full),
          midUrl: media(copies.mid),
          canvasUrl: media(copies.canvas),
          width: state.width ?? 0,
          height: state.height ?? 0,
          project: id,
        });
      } else {
        // A video shows once it's compressed and has its still.
        if (state?.state !== "done" || !state.video || !state.copies) continue;
        const made = status[previewStatusId(item.id)];
        const preview = made?.state === "done" ? made : made?.before;
        // Its stills are made again under the same names with a preview made by
        // hand: a new address then, as for the preview below.
        const v = preview?.state === "done" && preview.still ? `?v=${encodeURIComponent(preview.at)}` : "";
        out.push({
          url: media(state.copies.full) + v,
          midUrl: media(state.copies.mid) + v,
          canvasUrl: media(state.copies.canvas) + v,
          width: state.width ?? 0,
          height: state.height ?? 0,
          project: id,
          type: "video",
          video: media(state.video),
          // A preview made again keeps its file name, and browsers keep files
          // for a day (worker/site.ts): when it was made goes in its address,
          // so new cuts are a new file to them.
          ...(preview?.state === "done" && preview.video
            ? {
                preview: `${media(preview.video)}?v=${encodeURIComponent(preview.at)}`,
                ...(preview.small ? { previewSmall: `${media(preview.small)}?v=${encodeURIComponent(preview.at)}` } : {}),
                // Which parts of the film are in it, as it was made (new cuts
                // may be saved and still waiting).
                ...(preview.pieces ? { pieces: preview.pieces } : {}),
              }
            : {}),
        });
      }
    }
    // Only what a project really says about itself: one with nothing yet keeps
    // the site's placeholders (src/projects).
    const real = project.name !== id || project.kind || project.year || project.credits.length;
    if (real) info[id] = { name: project.name, kind: project.kind, year: project.year, credits: project.credits };
  }
  return { media: out, info, ...(splash ? { splash: media(splash) } : {}), built: new Date().toISOString() };
}

// Built and written only if no other publish wrote in between, so one built
// from older projects or statuses can't land after one built from newer ones.
export async function publishSite(bucket: R2Bucket) {
  return (await updateJson<SiteData>(bucket, SITE_KEY, () => buildSite(bucket))) as SiteData;
}
