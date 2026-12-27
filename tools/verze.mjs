// Doplní do sw.js seznam souborů a verzi spočítanou z jejich obsahu. Spusť po každé změně: node tools/verze.mjs
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("..", import.meta.url));
const dir = (d) =>
  readdirSync(root + d)
    .filter((f) => !/LICENSE/.test(f))
    .sort()
    .map((f) => d + "/" + f);
export function build() {
  const files = ["index.html", "manifest.webmanifest", ...["css", "js", "fonts", "icons", "vendor/pdfjs"].flatMap(dir)];
  const src = readFileSync(root + "sw.js", "utf8");
  const h = createHash("sha256");
  for (const f of files) h.update(f).update(readFileSync(root + f));
  const list = ["./", ...files.filter((f) => f !== "index.html")];
  const bare = src.replace(/^const VERSION = .*$/m, "").replace(/^const FILES = \[[^\]]*\];$/m, "");
  h.update(bare);
  return {
    src,
    out: src
      .replace(/^const VERSION = .*$/m, `const VERSION = "${h.digest("hex").slice(0, 12)}";`)
      .replace(/^const FILES = \[[^\]]*\];$/m, `const FILES = [\n${list.map((f) => `  "${f}",\n`).join("")}];`),
  };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { src, out } = build();
  if (src !== out) writeFileSync(root + "sw.js", out);
  console.log(out.match(/VERSION = "(.*)"/)[1]);
}
