import * as React from "react";
import { useLocation } from "wouter";
import { AboutPage } from "~/src/about";
import { Frame, type View } from "~/src/frame";
import { IndexPage } from "~/src/index-page";
import { InfiniteCanvas } from "~/src/infinite-canvas";
import { BEAT_MS, growGallery, hideGallery, INDEX_OUT_MS, setBehindPage, shrinkGallery } from "~/src/infinite-canvas/view-shrink";
import type { MediaItem } from "~/src/infinite-canvas/types";
import { releaseTransition, setPendingTransition } from "~/src/project/transition-origin";
import { ResearchPage } from "~/src/research";
import { SettingsPanel } from "~/src/settings";
import { SplashVideo } from "~/src/splash";
import { releaseAll, setGalleryAway } from "~/src/splash/hold";
import { MEDIA, SPLASH } from "~/src/work/data";

// What the site shows, loaded before the app (src/work/data).
const ALL_MEDIA: MediaItem[] = MEDIA;

// The project page, with GSAP, which only it uses, is a script of its own,
// fetched as the gallery first draws (20 Dec): bundled with the app it was 33KB
// more for the first paint to wait for, 1.3s to 1.6s on a phone's connection.
// By the time an image can be clicked it's long in. Not React.lazy: that shows
// a fallback first, and React holds what follows one back for 300ms, so the
// first flight of a visit set off a third of a second after the click; and one
// failed download would take the whole site off the page.
type ProjectPageType = (typeof import("~/src/project"))["ProjectPage"];
const loadProjectPage = () => import("~/src/project").then((m) => m.ProjectPage);
/** The page was loaded on a project's own link. */
const BEGAN_ON_PROJECT = window.location.pathname.startsWith("/project/");

/** How long the page on top has, once it's up, before the gallery's code comes in behind it (the index's rows have faded in by then)… */
const BEHIND_AFTER_MS = 1500;
/** …and, while its pictures are still on their way, at most. */
const BEHIND_AT_MOST_MS = 8000;

const VIEW_PATHS: Record<View, string> = { gallery: "/", index: "/index", research: "/research", about: "/about" };

// The intro splash plays once: not on a deep link (e.g. /project/x, whose page
// already covers the canvas), and not for a visitor who has seen it before.
// index.html decides, before anything paints, so the page's ground can match.
const SKIP_SPLASH = !document.documentElement.classList.contains("splash");

/**
 * The project a link asks for, if there is one. A link to one that's gone or
 * hidden, or cut short on its way here, shows the gallery, with its menu.
 * Project ids are the client's folder names, which may hold spaces. The router
 * has decoded the address already, all but a few signs (decodeURI): decoded
 * again, a name with a % in it was an error, and the page stayed blank.
 */
const projectOf = (location: string): string | null => {
  const name = location.match(/^\/project\/([^/]+)$/)?.[1];
  if (!name) return null;
  return ALL_MEDIA.find(({ project }) => project && (project === name || decodeURI(encodeURIComponent(project)) === name))?.project ?? null;
};

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function App() {
  const [location, navigate] = useLocation();
  const [ProjectPage, setProjectPage] = React.useState<ProjectPageType | null>(null);
  const [splashFrame, setSplashFrame] = React.useState<string | null>(null);
  const [splashAspect, setSplashAspect] = React.useState(16 / 9);
  const [splashDismissed, setSplashDismissed] = React.useState(SKIP_SPLASH);

  const projectId = projectOf(location);

  // The page itself follows a moment after its address, in pieces between
  // frames instead of all inside the click (React's deferred value): the
  // flight's first frames are its fastest.
  const openId = React.useDeferredValue(projectId);
  // Escape before there's a page to take it: in the moment after the click, or
  // for as long as its script is on its way on a slow connection. The gallery
  // stood still meanwhile, and nothing answered.
  const pageIsUp = !!ProjectPage && openId === projectId;
  React.useEffect(() => {
    if (!projectId || pageIsUp) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") navigate("/");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [projectId, pageIsUp]);

  // No project any more: the gallery takes input again. The page sees to that as
  // it goes, but Back can be pressed after the click and before there's a page.
  React.useEffect(() => {
    if (!projectId) releaseTransition();
  }, [projectId]);

  // The index, research and about are routes, so they survive a reload and the back button.
  const view: View = (Object.keys(VIEW_PATHS) as View[]).find((v) => VIEW_PATHS[v] === location) ?? "gallery";

  // Gallery and index hand over to each other (src/infinite-canvas/view-shrink.ts):
  // to the index, the gallery's images shrink away, a beat of white, then the
  // index's rows fade in from the top and its picture last; back, the index
  // fades to white and the images grow where they were. The nav shows where
  // you're going as soon as you click.
  const [pendingView, setPendingView] = React.useState<View | null>(null);
  const [leavingIndex, setLeavingIndex] = React.useState(false);
  const switching = React.useRef(false);

  // The gallery's scene (three.js, 250KB) and the project page's script come at
  // once where the gallery is the view. Where another page is, they wait until
  // that one is in, or until you head for the gallery (26 Dec): loaded
  // together, they held up the index's rows and Research's pictures by two
  // seconds on a phone's connection, for a gallery nobody saw yet.
  const [behind, setBehind] = React.useState(false);
  const wantsGallery = behind || pendingView === "gallery" || (view === "gallery" && !projectId);
  React.useEffect(() => {
    if (behind) return;
    if (wantsGallery) {
      setBehind(true);
      return;
    }
    const since = performance.now();
    const look = () => {
      const waiting = performance.now() - since < BEHIND_AT_MOST_MS && Array.from(document.images).some((img) => !img.complete);
      if (waiting) timer = window.setTimeout(look, 300);
      else setBehind(true);
    };
    let timer = window.setTimeout(look, BEHIND_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [behind, wantsGallery]);

  // The project page's script, or, if it didn't come, once more as a project is
  // opened. A browser may remember that it failed, and after a deploy it's gone
  // for good: then the project's own link is loaded anew, once, if the site can
  // be reached at all. If not, the gallery stays.
  React.useEffect(() => {
    if (ProjectPage || !(wantsGallery || projectId)) return;
    let left = false;
    loadProjectPage().then(
      (page) => left || setProjectPage(() => page),
      async () => {
        if (left || !projectId) return;
        const reached = await fetch("/", { method: "HEAD", cache: "no-store" }).then(
          (r) => r.ok,
          () => false
        );
        if (left) return;
        if (reached && !BEGAN_ON_PROJECT) window.location.reload();
        else navigate("/", { replace: true });
      }
    );
    return () => {
      left = true;
    };
  }, [projectId, ProjectPage, wantsGallery]);

  const goTo = async (next: View) => {
    // A project's route counts as the gallery, so Home from a project still goes.
    if (switching.current || (!projectId && next === view)) return;
    const handOver = !projectId && ((view === "gallery" && next === "index") || (view === "index" && next === "gallery"));
    if (!handOver) {
      navigate(VIEW_PATHS[next]);
      return;
    }
    switching.current = true;
    setPendingView(next);
    if (next === "index") {
      await shrinkGallery();
      await wait(BEAT_MS);
    } else {
      setLeavingIndex(true);
      await wait(INDEX_OUT_MS);
    }
    navigate(VIEW_PATHS[next]);
    setLeavingIndex(false);
    setPendingView(null);
    switching.current = false;
  };

  // The gallery's downloads trickle while another page is the view (src/splash/hold.ts).
  React.useEffect(() => setGalleryAway(view !== "gallery" || !!projectId), [view, projectId]);
  // Research and about cover the gallery, which stops drawing under them (view-shrink.ts).
  React.useEffect(() => setBehindPage((view === "research" || view === "about") && !projectId), [view, projectId]);

  // Whatever the route (the back button included): the gallery's images are
  // away under the index, and back whenever the gallery is the view.
  React.useEffect(() => {
    if (projectId) return;
    if (view === "gallery") void growGallery();
    else if (view === "index") hideGallery();
  }, [view, projectId]);

  // The splash is out of the way (its frame is in the gallery, or it gave up):
  // the gallery's held-back loading may all go (src/splash/hold.ts).
  const dismissSplash = () => {
    releaseAll();
    setSplashDismissed(true);
  };

  const handleMediaClick = (item: MediaItem, rect: { x: number; y: number; width: number; height: number }) => {
    if (item.project) {
      const projectImages = ALL_MEDIA.filter((m) => m.project === item.project);
      const startIndex = Math.max(
        0,
        projectImages.findIndex((m) => m.url === item.url)
      );
      setPendingTransition(rect, startIndex);
      navigate(`/project/${encodeURIComponent(item.project)}`);
    }
  };

  return (
    <>
      <SplashVideo
        visible={!splashDismissed}
        videoSrc={SPLASH}
        onDismiss={(frame, aspect) => {
          // With every project hidden there's no gallery to carry the frame
          // into (the scene draws nothing, so it never says it's ready): just go.
          if (!ALL_MEDIA.length) {
            dismissSplash();
            return;
          }
          setSplashFrame(frame);
          setSplashAspect(aspect);
        }}
        onSkip={dismissSplash}
      />
      <Frame view={pendingView ?? view} onViewChange={goTo} showNav={!projectId} />
      {wantsGallery && (
        <InfiniteCanvas
          media={ALL_MEDIA}
          onMediaClick={handleMediaClick}
          cameraFov={48}
          splashSrc={splashFrame ?? undefined}
          splashAspect={splashAspect}
          onSplashReady={dismissSplash}
          // Out of sight is gone for the visit: drop the frame and its texture.
          onSplashGone={() => setSplashFrame(null)}
        />
      )}
      {view === "research" && !projectId && <ResearchPage />}
      {view === "about" && !projectId && <AboutPage />}
      {view === "index" && !projectId && <IndexPage leaving={leavingIndex} />}
      {ProjectPage && projectId && openId === projectId && (
        <ProjectPage key={projectId} id={projectId} onClose={() => navigate("/")} />
      )}
      <SettingsPanel />
    </>
  );
}
