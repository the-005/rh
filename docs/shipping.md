# Shipping: the commit, the push and the ticket's record

Read this when the owner says to ship ("ship it", "push it", "log it") or says "snapshot this". While iterating, none of it happens: edits only, and the owner looks on the dev server (root `CLAUDE.md`, "How we work").

## Steps

1. If the change alters what an area's `CLAUDE.md` describes, update that file (the detail and, briefly, why).
2. `npm run check` (type check + lint), and fix what it finds.
3. Commit the specific files and push. Cloudflare builds staging from `main` in a minute or two.

   ```bash
   git add <files>
   git commit -m "concise description of what and why"
   git push origin main
   ```

4. The ticket's record (rules in the root `CLAUDE.md`, "Tickets"): the commit's bullet at the top of **Changes**, with its screenshots, and clips for motion, nested under it in the same edit (below). Any snapshots taken on the way (below) go under it too.
5. If the change moved a timing, easing, colour, size or threshold, its row in the tuning table.

## Screenshots and clips

- **Every shipped visible change gets a screenshot under its bullet.** The site only ever shows the latest version, so this is how ideas we've since overwritten can still be shown to the client. Shoot it at ship time, before the next change overwrites it: headless Chrome (playwright with `channel: "chrome"`) at 1440×900 against the dev server, in the state the change is about (a row hovered, idle, playing…), one shot per state when there are several. Save as JPEG at quality 85 (`sips -s format jpeg -s formatOptions 85`), upload with Notion's file upload, and nest it under the bullet with a short caption: a tab-indented `<image src="file-upload://…">caption</image>` line in the same edit that adds the bullet. **Motion gets a clip too** (transitions, playback, idle fades): playwright `recordVideo` at 1440×900, with a visible cursor dot added only for the recording (headless has none), then ffmpeg to H.264 MP4 (`-vf crop=1440:812:0:0`, since headless recordings carry a grey strip at the bottom, `-crf 26 -movflags +faststart -an`). The owner is on Notion's free plan, so each upload must stay **under 5 MB**; a 15s clip comes to about 0.4 MB.
- Create an `.mp4` upload with `content_type` `video/mp4`: the inferred `application/mp4` is refused.
- A phone change is shot at the phone's size too (the notes on recording phone clips are under "Touch" in `src/infinite-canvas/CLAUDE.md`).

## "Snapshot this"

The owner's way to keep an idea for the record without shipping it. Shoot the current state as above (a screenshot, and a clip if it moves), save it in `.snapshots/` (git-ignored) as `<YYYY-MM-DD>-<what>.jpg` or `.mp4`, and say where it is. At the next ship, upload it under that ticket's new bullet with a caption saying it was tried on the way, then delete it from `.snapshots/`.
