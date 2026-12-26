/**
 * Three ways for a project to say its name, kind, year and credits on its own
 * page (the "project info" ticket: "how it shows on the project page"; 26 Dec),
 * to compare. Only with ?info=a, b or c in the address; without it nothing of
 * this is on the page.
 *
 * a. At the end of the strip, after the last image, on the page's own ground.
 * b. Behind a word, Info, beside the ×: the index's open row over the strip.
 * c. With all of the strip: as the row arrives, and whenever it's held.
 *
 * All three use the index's own parts: one size of type, the hairline, the
 * greys and the blend.
 */

import * as React from "react";
import { PROJECTS } from "~/src/projects";
import styles from "./info.module.css";

export type InfoWay = "a" | "b" | "c";
const asked = new URLSearchParams(`${window.location.search}&${window.location.hash.slice(1)}`).get("info");
export const INFO_WAY: InfoWay | null = asked === "a" || asked === "b" || asked === "c" ? asked : null;

/** a: how wide the end of the strip is in a row, as a share of the window, and at least; never so much that the last image is off the screen. */
const END_SHARE = 0.36;
const END_MIN_PX = 340;
const END_MAX_SHARE = 0.6;

const detailsOf = (id: string) => PROJECTS.find((p) => p.id === id);

function Credits({ id }: { id: string }) {
  return detailsOf(id)?.credits.map((c, i) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: a fixed list, and a name can be in it twice
    <React.Fragment key={i}>
      <span className={styles.second}>{c.role}</span>
      <span className={styles.name}>{c.name}</span>
    </React.Fragment>
  ));
}

/**
 * a. How long the end is along the strip: a share of the window in a row; in a
 * column as tall as its text. The text is measured, so any number of credits
 * and a name of any length has its room.
 */
export function useEndLength(vertical: boolean, mainLen: number, crossLen: number) {
  const ref = React.useRef<HTMLDivElement>(null);
  const [tall, setTall] = React.useState(0);
  React.useLayoutEffect(() => {
    if (INFO_WAY === "a" && vertical && ref.current) setTall(ref.current.scrollHeight);
  }, [vertical, crossLen]);
  const most = mainLen * END_MAX_SHARE;
  const length = INFO_WAY !== "a" ? 0 : Math.min(most, vertical ? tall : Math.max(END_MIN_PX, mainLen * END_SHARE));
  return { ref, length: Math.round(length) };
}

export function InfoEnd({
  id,
  at,
  length,
  vertical,
  shown,
  inner,
}: {
  id: string;
  at: number;
  length: number;
  vertical: boolean;
  shown: boolean;
  inner: React.RefObject<HTMLDivElement | null>;
}) {
  const p = detailsOf(id);
  if (!p) return null;
  return (
    <div
      className={`${styles.end} ${vertical ? styles.endDown : ""}`}
      style={{
        transform: vertical ? `translate(0, ${at}px)` : `translate(${at}px, 0)`,
        ...(vertical ? { height: length } : { width: length }),
        opacity: shown ? 1 : 0,
      }}
    >
      <div className={styles.endText} ref={inner}>
        <span className={styles.name}>{p.title}</span>
        <span className={`${styles.second} ${styles.right}`}>{p.year}</span>
        <span className={`${styles.second} ${styles.wide}`}>{p.kind}</span>
        <div className={styles.credits}>
          <Credits id={id} />
        </div>
      </div>
    </div>
  );
}

/** b. The word beside the ×, and the row it opens. */
export function InfoRow({ id, open, shown, onToggle }: { id: string; open: boolean; shown: boolean; onToggle: () => void }) {
  const p = detailsOf(id);
  if (!p) return null;
  return (
    <>
      <button
        type="button"
        className={`${styles.word} ${shown ? styles.wordShown : ""} ${open ? styles.wordOn : ""}`}
        aria-expanded={open}
        onClick={onToggle}
      >
        Info
      </button>
      {/* The strip fades back under the row; a click anywhere on it closes it. */}
      <div className={`${styles.veil} ${open ? styles.open : ""}`} data-info-veil aria-hidden="true" />
      <div className={`${styles.openRow} ${open ? styles.open : ""}`} aria-hidden={!open}>
        <span className={styles.rowName}>{p.title}</span>
        <span className={`${styles.second} ${styles.rowKind}`}>{p.kind}</span>
        <span className={`${styles.second} ${styles.rowYear}`}>{p.year}</span>
        <div className={`${styles.credits} ${styles.rowCredits}`}>
          <Credits id={id} />
        </div>
      </div>
    </>
  );
}

/**
 * c. Beside all of the strip: under the row, or either side of the column. It
 * comes with the wave, goes as the zoom begins, and is back for as long as the
 * strip is held or pinched.
 */
export function InfoWhole({ id, shown, vertical, edge }: { id: string; shown: boolean; vertical: boolean; edge: number }) {
  const p = detailsOf(id);
  if (!p) return null;
  return (
    <div
      className={`${vertical ? styles.beside : styles.under} ${shown ? styles.wholeShown : ""}`}
      style={{ "--edge": `${edge}px` } as React.CSSProperties}
    >
      <div className={styles.left}>
        <span className={styles.name}>{p.title}</span>
        <span className={styles.second}>{p.kind}</span>
        <span className={styles.second}>{p.year}</span>
      </div>
      <div className={styles.credits}>
        <Credits id={id} />
      </div>
    </div>
  );
}
