/**
 * What a project says about itself, on its own page (the owner's pick of three,
 * 26 Dec: "closest to continuing that design language"): the word Info beside
 * the ×, and the index's own open row over the strip, which fades back under
 * it. A press anywhere, a scroll, an arrow or Escape puts it away.
 */

import * as React from "react";
import { PROJECTS } from "~/src/projects";
import styles from "./info.module.css";

export function Info({
  id,
  open,
  shown,
  leaving,
  onToggle,
}: {
  id: string;
  open: boolean;
  /** The strip is up: the word is there with the counter. */
  shown: boolean;
  /** The project is closing. */
  leaving: boolean;
  onToggle: () => void;
}) {
  const p = PROJECTS.find((project) => project.id === id);
  if (!p) return null;
  return (
    <>
      <button
        type="button"
        className={`${styles.word} ${shown ? styles.wordShown : ""} ${open ? styles.wordOn : ""}`}
        aria-expanded={open}
        // Not there yet while the project arrives: the keyboard passes it by.
        tabIndex={shown ? 0 : -1}
        onClick={onToggle}
      >
        Info
      </button>
      {/* Closing the project, both go at once, as the strip does: fading, they lay over the image's flight home. */}
      {!leaving && <div className={`${styles.veil} ${open ? styles.open : ""}`} aria-hidden="true" />}
      {!leaving && (
        <div className={`${styles.sheet} ${open ? styles.open : ""}`} aria-hidden={!open}>
          <div className={styles.row}>
            <span className={styles.name}>{p.title}</span>
            <span className={`${styles.second} ${styles.kind}`}>{p.kind}</span>
            <span className={`${styles.second} ${styles.year}`}>{p.year}</span>
            <div className={styles.credits}>
              {p.credits.map((c, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: a fixed list, and a name can be in it twice
                <React.Fragment key={i}>
                  <span className={styles.second}>{c.role}</span>
                  <span className={styles.name}>{c.name}</span>
                </React.Fragment>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
