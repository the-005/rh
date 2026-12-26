// Stands in for src/work/data on the try-out page (vite.tryout.config.ts): the
// pictures lie beside the page, and the address says which details to show.
import type { MediaItem } from "~/src/infinite-canvas/types";
import type { ProjectInfo } from "~/src/projects/info";
import builtInInfo from "~/src/projects/info.json";
import media from "./media.json";

const asked = new URLSearchParams(window.location.hash.slice(1));
// Every page asks for "/" + url. With the host in front that's "//host/folder/…",
// so the pictures are found wherever the page is served from.
const here = `/${window.location.host}${window.location.pathname.replace(/[^/]*$/, "")}`;

export const MEDIA: MediaItem[] = (media as MediaItem[]).map((m) => ({
  ...m,
  url: here + m.url,
  midUrl: here + m.midUrl,
  canvasUrl: here + m.canvasUrl,
}));

const HELIOT = builtInInfo["PR-02_HE"];
const MORE = [
  { role: "Photography", name: "Firstname Lastname" },
  { role: "Art direction", name: "Firstname Middle Lastname" },
  { role: "Set design", name: "Studio Name" },
  { role: "Make-up", name: "N. Surname" },
  { role: "Hair", name: "Name Double-Surname" },
  { role: "Post-production and retouching", name: "Firstname van der Lastname-Surname" },
];
const credits = Number(asked.get("credits") ?? 3);
export const INFO: Record<string, ProjectInfo> = {
  ...builtInInfo,
  "PR-02_HE": {
    ...HELIOT,
    ...(asked.get("name") === "long" ? { name: "Project name for a campaign in several parts, chapter two" } : {}),
    // Heliot Emil's own three; stand-ins for any other number.
    credits: credits === 3 ? HELIOT.credits : MORE.slice(6 - credits),
  },
};
export const SPLASH = "";
export async function loadSiteData() {}
