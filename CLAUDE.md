# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository. It is the short version, read on every step. The detail for each part of the site sits in that folder's own `CLAUDE.md`, which Claude Code loads once a file in the folder is read (see "Where the detail is").

## Project

A photography portfolio website built as a 3D infinite pannable space. Uses React 19 + React Compiler, Three.js, React Three Fiber, GSAP (the project page), TypeScript, and Vite.

## How we work

**Do the narrow thing.** This site doesn't behave like a usual website (see "How the gallery moves"), and simple requests have been taken for a rethink before. Take the smallest reading of a request that does what it says. Don't rework, restyle or "improve" anything it didn't name, even when it looks odd: it is almost certainly a rule the owner asked for, and the area's `CLAUDE.md` says why. If a request could mean two different changes, ask one short question first. If doing it would break a rule written in an area's file, say which rule and ask. A new direction the owner hasn't seen yet is tried in a lo-fi artifact first, not on the site; refining what's decided goes straight into the code.

**Look locally; ship when it's settled.** The owner keeps `npm run dev` running in a terminal of their own: `http://localhost:5173` on the laptop, and the "Network" address it prints on a phone on the same Wi-Fi. Every save shows in about a second. Two limits: the iPhone's motion sensor needs https, so phone tilt can only be tried online (ask first; a branch other than `main` gets its own Cloudflare preview build without touching staging); and **`npm run dev` has no Worker**, so it shows the built-in 11 projects with no videos, video previews, admin-made projects, admin order or admin splash. To check those, run the local Workers (`admin/CLAUDE.md`, "Local dev") or try them online. While iterating:

- edit only: no commit, no push, no screenshots or recordings, and in Notion only what "Tickets" says happens at the start (a ticket to **In progress**, a new request as a **Backlog** ticket);
- the owner looks and says what's next;
- don't check in a headless browser by default: the owner's eyes on the dev server are the check. Use headless Chrome when asked, or for what an eye can't judge (timings, dropped frames, flicker, a throttled phone). Its quirks are written down where they bit: it renders on the real GPU (`src/project/CLAUDE.md`, Zoom), it ignores synthetic wheels in the bottom ~80px (`src/index-page/CLAUDE.md`), and recording a phone or throttling one is under Touch in `src/infinite-canvas/CLAUDE.md`. Use the owner's dev server (the port their `npm run dev` printed); if none is running, start one and leave it running. Never kill one (`pkill -f vite`): it's theirs.

**Ship when told** ("ship it", "push it", "log it"): `npm run check`, commit the specific files, push to `origin main` (Cloudflare deploys staging from it), then the ticket's record with screenshots. The steps are in `docs/shipping.md`; read it then. **"Snapshot this"** keeps the current state for the record without shipping it (also in `docs/shipping.md`).

**One task per session.** Every step re-reads the whole conversation, so a long session gets slower and far more expensive: by December, sessions ran to ~900k tokens and the average step read ~450k. When the owner moves to an unrelated task, remind them once that `/clear` starts a fresh session; git, Notion and these files carry everything shipped over. If there are unshipped edits, say so first: the files keep the edits, but nothing keeps why they were made.

**Keep this file short.** Rules and the map stay here; a change's detail and its history go in its area's `CLAUDE.md`, written at ship time (`docs/shipping.md`, step 1) and committed with the change. Keep it to about 20 KB (it was 107 KB in December).

Repository: `https://github.com/the-005/rh`

## Tickets

The owner tracks the work on a Notion board: the **Projects** database on the `rh` page (`collection://3dca5953-9846-8098-b2dc-000b94ef2427`), reached through the Notion MCP server. Keep it current as part of the git workflow:

- **Starting work on a ticket:** set it to **In progress**. Work that isn't online yet stays there while the owner looks at it.
- **To be reviewed** (since 25 Dec, the owner: "let's move them to a to be reviewed section"), between In progress and Done: for work that's finished **and online** and only needs somebody to look. Ruben sees the board and looks at staging, so nothing goes there before it's pushed.
- **Ruben (the client) is on the board itself** since 4 Oct: the board only, not the `rh` page, Meetings or the tuning table, so **write every ticket as if he reads it**. The board's description tells him how to give feedback: he comments in a ticket's Comments box (at the top, under Status) rather than editing it, adds new things as tickets, and approves by commenting "approved". His comments and tickets are feedback for the owner: check with the owner before acting on them. Approval means Done, which only the owner sets. A ticket that needs his input in a meeting is linked to the meeting, through the meeting's Tickets property and its agenda.
- **Every pushed commit goes in its ticket's record.** A ticket page is three sections: **About project** (what it is), **Action items** (open to-dos only), then **Changes**, the record of every revision. Add each commit at the **top** of Changes, newest first, as a bullet: the short hash linked to `https://github.com/the-005/rh/commit/<hash>` in code style, then a short, clear line on what changed. No dates. Insert by replacing the `### Changes` heading with itself plus the new bullet. The record exists because changes get revised and reversed often; log reversals too, and don't edit or delete old entries.
- **Every shipped visible change gets a screenshot under its bullet**, and motion a clip; how is in `docs/shipping.md`. The site only ever shows the latest version, so this is how ideas we've since overwritten can still be shown to the client.
- **A new request, or a loose end we leave open:** a new **Backlog** ticket from the database's template (it has the three sections). Titles are short and lowercase, like the rest of the board. Set Page and Scale; leave Priority to the owner.
- **The tuning table** (`collection://dd6292d7-c17f-4b38-ba0d-daba5f3afebd`, on the `rh` page) lists every timing, easing, colour, size and threshold the motion depends on, one row per value, with the constant or CSS rule to edit. Sorted by Step it reads as each page's timeline. When a commit changes one of these, update its row in the same pass, and add rows for new ones. The index, project and research pages are in; add other pages as we work on them.
- **Which ticket a change goes in:** when it isn't clear, ask at ship time.
- **Never set Done.** The owner does, or says to.

## Commands

Node 22 is required (see `.nvmrc`). Node is installed via Homebrew — prefix commands with `export PATH="/opt/homebrew/opt/node@22/bin:$PATH" &&` if `npm` is not in PATH.

```bash
npm run dev          # start dev server (network accessible)
npm run build        # TypeScript compile + Vite bundle
npm run check        # type check + lint (run before committing)
npm run check:types  # TypeScript only
npm run check:biome  # Biome lint only
npm run format       # auto-format with Biome
npm run work:images -- "<client folder>"  # web copies of the Work images (see `scripts/CLAUDE.md`)
npm run research:images -- "<folder>"      # web copies of the Research images (see `scripts/CLAUDE.md`)
npm run build:admin  # type check + build the admin page (admin/dist)
npm run dev:admin    # build the admin and run its Worker locally on :8787 (see `admin/CLAUDE.md`)
```

**`work:images` deletes anything in `public/work/` that the client folder doesn't account for**, and on staging the admin's 11 imported projects point at those files: read `scripts/CLAUDE.md` before running it.

Linting/formatting is **Biome** (not ESLint/Prettier). Config in `biome.jsonc`.

## Where the detail is

The owner's words, the code, and where its detail is. A folder's `CLAUDE.md` is loaded by itself once a file in that folder is opened with the Read tool (reading through Bash, `cat`, `grep` or `sed`, doesn't load it). Before changing an area, open its `CLAUDE.md` with Read so its rules are in front of you. The two files in `docs/` are not loaded by themselves: read them when the row says.

| The owner says | Code | Detail |
|---|---|---|
| the gallery, the canvas | `src/infinite-canvas/` | `src/infinite-canvas/CLAUDE.md`: the engine, the cursor, touch, phone tilt, the gallery ↔ index move, video previews, tuned values |
| the strip, a project, the project page | `src/project/` | `src/project/CLAUDE.md`: the owner's priority surface |
| the index | `src/index-page/` | `src/index-page/CLAUDE.md` |
| research | `src/research/` | `src/research/CLAUDE.md` |
| the splash, the intro video | `src/splash/` | `src/splash/CLAUDE.md` |
| the settings panel (Shift+S), light and dark | `src/settings/` | `src/settings/CLAUDE.md` |
| a project's name, kind, year, credits; the placeholders | `src/projects/` | `src/projects/CLAUDE.md` |
| the admin, the CMS, the Preview Cutter, processing, uploads, storage | `admin/`, `scripts/process-media.ts`, `worker/site.ts` | `admin/CLAUDE.md` (open it yourself when the code is in `scripts/` or `worker/`: their own files only point to it) |
| the image copies (Work, Research), Squoosh settings | `scripts/media.ts`, `scripts/prepare-*.ts` | `scripts/CLAUDE.md` |
| staging, Cloudflare, Access, Netlify | `wrangler.jsonc`, `admin/wrangler.jsonc`, `netlify.toml` | `docs/hosting.md` (read it before touching these) |
| ship it, the Notion record, screenshots, clips | | `docs/shipping.md` (read it when shipping) |

**Files outside those folders**, and the detail that covers them:

- `index.html`: decides whether the splash plays (the `splash` class), applies the theme before anything paints, preloads `/api/site` (`src/splash/`, `src/settings/`, `admin/` files).
- `src/index.css`: the font and its one size (here, "Typeface"), the page ground (`--color-background`, black only under the splash), the tap highlight (`src/splash/` and `src/settings/` files).
- `src/index.tsx` and `src/work/data.ts`: the app is imported only after `loadSiteData()`, because `MEDIA` and `INFO` are read at module level (`admin/CLAUDE.md`, "The site reads its projects from storage").
- `src/app/index.tsx`: `goTo` (the gallery ↔ index move) and `cameraFov` (`src/infinite-canvas/CLAUDE.md`), `SKIP_SPLASH` (`src/splash/CLAUDE.md`), the project page as a script of its own (`src/project/CLAUDE.md`).
- `src/frame-clock.ts`: time for motion in whole frames of the screen, for the gallery, the project page and GSAP (`src/infinite-canvas/CLAUDE.md`, "Since 24 December").
- `public/_headers`, `vite.config.ts`'s `loadAtOnce`: `docs/hosting.md`.
- `src/frame/index.tsx`: below; its Dark/Light link is in `src/settings/CLAUDE.md`.
- `.github/workflows/process-media.yml`: `admin/CLAUDE.md`, "Processing".

**Where areas touch.** A change on one side can break the other, so read both files:

- **Gallery ↔ project page:** the clicked image's flight in and out is drawn by `MediaPlane` in `src/infinite-canvas/scene.tsx` (`getHeroTween`) and coordinated by `src/project/transition-origin.ts`; while a project is open the canvas is dimmed, frozen and paused.
- **Gallery ↔ index:** `src/infinite-canvas/view-shrink.ts`, sequenced by `goTo` in `src/app/index.tsx`, with the index's rows fading in (`src/index-page/`).
- **Gallery ↔ splash:** `SplashPlane` in `scene.tsx`; `src/splash/hold.ts` holds back the gallery's downloads and video previews.
- **Settings → everything:** the colours set every page's ground, the canvas and the scene's fog ("Site-wide conventions", below).
- **Admin → site:** `site.json` from storage (`/api/site`, `src/work/data.ts`), the media items' shape, videos and their previews.
- **Phones:** touch, tilt and the phone texture size are in the gallery's file; the column strip is in the project page's; `PhoneIndex` is in the index's.

## Site-wide conventions

These hold on every page; the reasons are in the area files.

- **The site's text is drawn light and blended by `mix-blend-mode: difference`** (the frame, the index rows, the strip's counter and ×), so it reads dark on white and light over a picture. A transform or a new stacking context on a parent cuts blended text off from what's behind it: the index moves its rows by `top`, not a transform, for that reason.
- **Colours come from variables, with the site's own value as the fallback**: grounds `var(--site-bg, …)`, plain text `--site-text`, blended text `--ink`. That's what dark mode and the settings panel work through, so don't hard-code white or black (`src/settings/CLAUDE.md`).
- **The page ground is white everywhere** (`#111111` in dark mode), and black only under the splash (`:root.splash`).
- **The site's in-out curve is `cubic-bezier(0.42, 0, 0.58, 1)`**: the index's row moves, the strip's zoom, research's change of view.
- **No tap highlight**: `-webkit-tap-highlight-color: transparent` on `body`, site and admin.
- The tab title is `rh wip` and the favicon a plain black square (`public/favicon.svg` + `favicon.png`).

## How the gallery moves

This is what has needed explaining most. In plain words: scrolling doesn't move the camera. It moves every image along its own depth, and the screen is split through the middle (left and right, or top and bottom when the window is taller than it's wide): one scroll brings the images on one side closer and sends the other side's away, at the same time. Which side an image is on is worked out from the camera every frame, so panning past an image flips its direction. Each image is placed once, ahead of the view: it goes on into the distance, or past the camera, and is there again when you scroll back. Everything else about the canvas is in `src/infinite-canvas/CLAUDE.md`.

**The split.** Scrolling gives a move through depth, applied to each image's `depth` rather than to the camera (`Composer.move`; on screen `z = INITIAL_CAMERA_Z - depth`). Images right of the camera zoom in on scroll-up and those left of it zoom out; **when the window is taller than it's wide, the split is top/bottom instead** (the owner, 7 Nov, starting the phone version; the top half behaves as the right does). It's worked out every frame against the camera and the window's shape (`away` in `composer.ts`), so images flip direction when the camera pans past them, and turning a phone or resizing the window switches the split at once with no reload (nothing jumps: it only sets which way each image moves while scrolling). **This camera-relative flip is a non-negotiable design feature** — do not replace it with fixed per-image directions. What the gallery shows, and that two images never rest stuck together, is composed ahead along the scroll: `src/infinite-canvas/CLAUDE.md`, "The composer". (Until 24 Dec the images sat in a lattice and came round again every 900 units; that's gone.)

## Hosting

The detail is in `docs/hosting.md`; read it before touching any of this.

- **Staging** is https://rh.rh-3b6.workers.dev: the `rh` Worker in the owner's separate "rh" Cloudflare account, built from GitHub on every push to `main` (other branches get preview builds). **The admin** is a second Worker, `rh-admin`, at https://rh-admin.rh-3b6.workers.dev, built from the same repo and behind Cloudflare Access.
- **Never merge Cloudflare's PR that "fixes" the Worker name** in `wrangler.jsonc`: it would rename the site's Worker.
- **`vite.config.ts` must keep `base: "/"`**: relative asset URLs left a direct load of `/project/<id>` blank.
- Workers assets are capped at 25 MiB a file, so large media stays out of `public/` and git. The one exception is `public/PR-01_DE_58.mp4`, the owner's edit: it stays **uncommitted**, and is never deleted from `public/` (a local build copies it into `dist/`, where it breaks the local Worker: delete it from `dist/`).
- Netlify is off: `netlify.toml` only forwards old addresses to Cloudflare.

## Media

Two sets of images: **Work**, what the gallery, the project pages and the index show (`src/work/manifest.json`), and **Research**, its own page (`src/research/manifest.json`). Say "Work" for the first set; "project" means a single one. On staging the site reads its media and project details from the admin's `site.json`; the manifest and `info.json` are the fallback, and what `npm run dev` shows. Each Work image has three copies: 3000px (`url`), 1500px (`midUrl`) and 1000px (`canvasUrl`). The encoding settings are the owner's manual Squoosh process and are fixed: change them only when asked. Detail, and the client's folders, in `scripts/CLAUDE.md`.

## Typeface

The site's sans is **Neue Haas Grotesk Text** (Linotype/Monotype), set as `--font-sans` in `src/index.css`. It's served from `public/fonts/neue-haas-grotesk-text/`, six WOFF2 files (400/500/700, roman and italic) converted from the owner's desktop TTFs, and `regular.woff2` is preloaded in `index.html`. The fallback is Helvetica Neue/Arial; Google Fonts is no longer loaded. **Licence:** the TTFs are a desktop licence (workstation only, no distribution). The owner chose to serve them anyway while the site is unofficial and shared with friends. **It needs a web licence before launch.** The family has no Light, so the site's `font-weight: 300` renders as Regular.

**Size: one, 12px, everywhere** (`--font-size` on `:root` in `src/index.css`, set on `body` and used by every rule that sets a size), until the UI is refined (the owner, 2 Nov; 14px was tried first the same day). The root's `font-size: 12px` is the rem all the spacing is measured in; don't change it to change the type. Only the canvas's debug readout keeps its own small monospace size.

**Case and tracking:** no `text-transform: uppercase` and no `letter-spacing`. Text is set as written, in sentence case (nav labels come from `LABELS` in `src/frame/index.tsx`), at the font's default spacing.

## Architecture

### Data flow
`src/work/manifest.json` → `App` → `InfiniteCanvas` → Three.js scene

Media items are `{ url, midUrl, canvasUrl, width, height, project }`. Images live in `public/work/`; the canvas loads `canvasUrl` (1000px); the index loads `midUrl` (1500px; `/index?copy=3000` shows the full-size one to compare, `fileFor` in `src/index-page/index.tsx`); the project page starts most images on `midUrl` and upgrades them to `url` (3000px) (see `src/project/`). The index tried the 1000px copy first (2 Nov): on a retina laptop it shows a 4:5 image about 1190px tall, so 1000px was enlarged ~1.2× and a little soft. Items with a matching `project` field are grouped into a project page accessible by clicking the image. There is no category split (the old art/commerce filter is gone).

Since 4 Nov the site first loads `site.json` from storage (the admin's projects, in its order) and falls back to the built-in manifest and `info.json`, as `npm run dev` always does: `admin/CLAUDE.md`, "The site reads its projects from storage".

### Smaller pieces

**`src/app/index.tsx`** — root `App`; wires manifest → `InfiniteCanvas` + `SplashVideo` + `Frame`. There is no loading overlay or progress bar (removed at the owner's request); planes simply fade in as their textures arrive.

**`src/frame/index.tsx`** — HTML overlay header. The top row carries a `Home` wordmark at the left — a placeholder for the logo, and the way back to the canvas — **Gallery and Index centred on the page** (`.frame__centre`, absolutely centred; the two views of the same work) and Research and About at the right. **On a phone (up to 600px wide) they sit in the middle of the space between Home and Research instead** (24 Dec): centred on the page, Index ran into Research, by 30px at 320 wide. **The Gallery/Index toggle shows only on those two views** (the owner, 4 Oct); Research and About have the wordmark and the right-hand links only. Both inherit the frame's `mix-blend-mode: difference`, so they read white over the canvas and black over the index, about and project pages. The nav is hidden while a project is open (`showNav`); a link to a project that doesn't exist shows the gallery, with the nav.

**`src/about/index.tsx`** — `AboutPage`: the third view, at `/about`, on the same white as the index, at `z-index: 100` under the frame. **Currently empty**: all placeholder copy (statement, contact, studio, services, clients) was removed at the owner's request, pending real text. The old two-column layout is in git history (before this change).

### Code rules

**React Compiler**: `babel-plugin-react-compiler` is active. Do not add manual `useMemo`/`useCallback`.

`~` resolves to the repo root (configured in `vite.config.ts`). Imports look like `~/src/utils`.
