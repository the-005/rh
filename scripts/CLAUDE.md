# Media: how the image copies are made

Moved word for word from the root `CLAUDE.md` on 18 Dec, so it loads only when work touches this folder (Claude Code adds a folder's `CLAUDE.md` once a file in it is read). **Every rule here was asked for by the owner; the reasons are written down so they don't get undone.** If a change would go against one, say so and ask first.

**On staging the admin's 11 imported projects point at the `public/work/` files** (`admin/CLAUDE.md`, "The site reads its projects from storage"), so deleting or renaming them breaks staging, and `work:images` deletes what the client folder doesn't account for. Projects made in the admin live in storage, not here.

`process-media.ts` (the admin's processing job, images and videos) is described in `admin/CLAUDE.md` ("Processing").

The site has two sets of images. **Work** is what the canvas (gallery), the project pages and the index show; they share `src/work/manifest.json`. **Research** is the outlier: its own page and its own `src/research/manifest.json`. Say "Work" for the first set. "Project" means a single one.

Both scripts encode through `scripts/media.ts`, which follows the owner's manual Squoosh process so a scripted batch matches a hand-made one. Treat these settings as fixed; change them only when asked:

- **JPEG through MozJPEG (Squoosh's JPEG encoder), quality 85**, progressive. **No copy over 1 MB** (the owner, 2 Nov): when 85 comes out bigger, `encode` steps the quality down one at a time, only as far as that image needs (floor `MIN_QUALITY` 60). It touches the grainiest or most detailed scans only: 11 of 245 Work images, now at 73–84; the script prints each one.
- **Longest side 3000px, never enlarged.** It's a photography site, so keep the most resolution the cap allows; don't lower it to save bytes.
- Turned upright from the camera's rotation tag, converted to sRGB from any embedded profile, metadata stripped — as Squoosh does.
- **Order comes from the name**, natural sort (`_2` before `_10`). Don't reorder by hand; rename the source.
- Images only. Videos have no process yet.

Originals are never written. Copies newer than their source are skipped (`--force` redoes them).

**Work** — `npm run work:images -- "<client folder>"`. The client folder holds one folder per project. **The folder name is the project's title, used as-is** (`PR-02_HE`), and also its `/project/:id`. Images sit in subfolders (`PR-02_IMG`, `PR-01_IMAGES`) or loose; subfolders with `VID` in the name are skipped. Each image gets three copies: `public/work/<project>/<name>.jpg` at 3000px for the project page once it's settled, `public/work/<project>/1500/<name>.jpg` at **1500px for the index and for the project page until it upgrades** (the owner, 2 Nov: "1500 is the new 1000", after the index on the 1000px copy looked a little soft on retina; about 22MB for all 245), and `public/work/<project>/canvas/<name>.jpg` at **1000px for the canvas**, which holds every texture on the GPU at once (3000px would be about 8GB for 245 images). The client folder is the source of truth: anything in `public/work/` it no longer accounts for is deleted, and `src/work/manifest.json` — `{ url, midUrl, canvasUrl, width, height, project }[]` — is rebuilt every run. The client folder today is `~/Downloads/[optimize + format]`: 11 projects, PR-01_DE … PR-012_PV (no PR-10), 245 images.

**Research** — `npm run research:images -- "<source folder>"` writes three copies (24 Dec): `public/research/<name>.jpg` at 3000px, `public/research/1000/<name>.jpg` at **1000px for tablets** (the size of the Work images' canvas copy), and `public/research/420/<name>.jpg`, **420px wide for phones**, sized by its width because the page's columns are; then rebuilds `src/research/manifest.json` — `{ url, width, height, copies: { url, width }[] }[]` — from everything in `public/research/`. Run it once per source folder. Since it adds and never removes, replacing the set means deleting the images in `public/research/`, `public/research/1000/` and `public/research/420/` first. Today's set is Ruben's Tomato Workshop (`~/Downloads/JPEG (CROPS)`, 21 images, about 7MB at 3000px). It replaced the PR-01_DE placeholders on 26 Oct. The workshop also came as `JPEG (FULL)`: the same 21 frames uncropped, mostly portrait 2:3. Most crops are straight cuts of those frames, several are enlarged as well (up to 1.36×, #3 and #14 also turned 90°), and #12 is the uncropped frame regraded.

In the client's folders, images and videos mostly share one number sequence per project: the gaps in the image numbers are videos. Not every file follows it; PR-01 has `_64`/`_65` as both a JPEG and an MP4, some videos have unnumbered names (`DFC_P20_04.mp4`), and PR-04_FC's images aren't numbered at all (`FASHIONCLASH COVER.jpg`, `FC24_01.jpg` … `spatial 02.jpg`), so they sort by name.
