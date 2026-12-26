// The try-out page's pictures: node tryout/pictures.mjs <folder>
import fs from "node:fs";
import path from "node:path";
import manifest from "../src/work/manifest.json" with { type: "json" };

const out = process.argv[2];
const list = [];
const seen = {};
for (const m of manifest) {
  seen[m.project] = (seen[m.project] ?? 0) + 1;
  const whole = m.project === "PR-02_HE";
  if (!whole && seen[m.project] > 3) continue;
  const copy = (from) => {
    const to = `img/${String(list.length + 1).padStart(2, "0")}.jpg`;
    fs.mkdirSync(path.join(out, "img"), { recursive: true });
    fs.copyFileSync(path.join("public", from), path.join(out, to));
    return to;
  };
  const file = copy(whole ? m.midUrl : m.canvasUrl);
  list.push({ ...m, url: file, midUrl: file, canvasUrl: file });
}
fs.writeFileSync("tryout/media.json", JSON.stringify(list));
console.log(list.length, "pictures");
