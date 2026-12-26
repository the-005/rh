// The site's own project page and index, on their own, for the try-out page.
// #page=project|index  info=a|b|c  dark=a|b  theme=light|dark  start=<image>
// do=end|info: once the strip is up, it goes to its end or opens Info by itself.
import * as React from "react";
import { createRoot } from "react-dom/client";
import "~/src/index.css";
import { Frame } from "~/src/frame";
import { IndexPage } from "~/src/index-page";
import { ProjectPage } from "~/src/project";
import { setPendingTransition } from "~/src/project/transition-origin";
import { setTheme } from "~/src/settings/store";

const asked = new URLSearchParams(window.location.hash.slice(1));
const theme = asked.get("theme");
if (theme === "light" || theme === "dark") setTheme(theme);
const onIndex = asked.get("page") === "index";
const start = Number(asked.get("start") ?? 0);
const open = () => setPendingTransition({ x: 0, y: 0, width: 0, height: 0 }, start);
if (!onIndex) open();

function TryOut() {
  // Closed, it opens again: there's no gallery here to go back to.
  const [round, setRound] = React.useState(0);
  const again = () => {
    open();
    setRound(round + 1);
  };
  return (
    <>
      <Frame view={onIndex ? "index" : "gallery"} onViewChange={onIndex ? () => {} : again} showNav={onIndex} />
      {onIndex ? <IndexPage /> : <ProjectPage key={round} id="PR-02_HE" onClose={again} />}
    </>
  );
}

const act = asked.get("do");
const waiting = window.setInterval(() => {
  if (!act || !document.querySelector('[class*="counterShown"]')) return;
  window.clearInterval(waiting);
  window.setTimeout(() => {
    if (act === "end") for (let i = 0; i < 60; i++) window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight" }));
    if (act === "info") document.querySelector<HTMLElement>("button[aria-expanded=false]")?.click();
  }, 1300);
}, 100);

createRoot(document.getElementById("root") as HTMLElement).render(<TryOut />);
