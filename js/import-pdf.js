// Čtení písniček z PDF přímo v zařízení. Umí export z Ultimate Guitar (neproporcionální písmo)
// i obyčejný tisk stránky, kde akordy stojí nad textem v proporcionálním písmu.
import * as pdfjs from "../vendor/pdfjs/pdf.min.mjs";
import { isCL, isTab, tidy } from "./music.js";

pdfjs.GlobalWorkerOptions.workerSrc = new URL("../vendor/pdfjs/pdf.worker.min.mjs", import.meta.url).href;

export async function readPdf(data, fileName = "") {
  const task = pdfjs.getDocument({ data, isEvalSupported: false });
  let doc;
  try {
    doc = await task.promise;
  } catch (e) {
    throw Error(e?.name === "PasswordException" ? "PDF je chráněné heslem." : "Soubor nejde otevřít jako PDF.");
  }
  try {
    const pages = [];
    for (let i = 1; i <= doc.numPages; i++) pages.push(await readPage(await doc.getPage(i)));
    if (!pages.flat().length) throw Error("V PDF není text, nejspíš je to obrázek nebo sken.");
    const meta = (await doc.getMetadata().catch(() => null))?.info?.Title || "";
    return toSong(pages, fileName, meta);
  } finally {
    task.destroy();
  }
}

async function readPage(page) {
  // Safari neumí procházet stream přes for await, proto ho čteme ručně.
  const items = [],
    styles = {},
    reader = page.streamTextContent().getReader();
  for (let r; !(r = await reader.read()).done;) {
    items.push(...r.value.items);
    Object.assign(styles, r.value.styles);
  }
  return items
    .filter((i) => i.str?.trim())
    .map((i) => ({
      s: i.str,
      x: i.transform[4],
      y: page.view[3] - i.transform[5],
      w: i.width,
      h: Math.hypot(i.transform[2], i.transform[3]),
      mono: styles[i.fontName]?.fontFamily === "monospace",
    }));
}

/* Kousky textu se stejnou linkou písma patří na jeden řádek. */
function rows(items) {
  const R = [];
  for (const i of [...items].sort((a, b) => a.y - b.y)) {
    const r = R.findLast((r) => Math.abs(r.y - i.y) < 2.5);
    r ? r.i.push(i) : R.push({ y: i.y, i: [i] });
  }
  for (const r of R) {
    r.i.sort((a, b) => a.x - b.x);
    r.h = Math.max(...r.i.map((i) => i.h));
  }
  return R;
}

const common = (a) => {
  const m = new Map();
  for (const v of a) m.set(v, (m.get(v) || 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1])[0]?.[0];
};

function monoLines(pages) {
  const out = [];
  for (const p of pages) {
    const M = p.filter((i) => i.mono);
    if (!M.length) continue;
    const cw = +common(M.flatMap((i) => Array([...i.s].length).fill((i.w / [...i.s].length).toFixed(2))));
    const x0 = Math.min(...M.map((i) => i.x));
    let prev = null;
    for (const r of rows(M)) {
      if (prev !== null && r.y - prev > r.h * 2.1) out.push("");
      prev = r.y;
      const L = [];
      for (const i of r.i) [...i.s].forEach((c, k) => (L[Math.round((i.x - x0) / cw) + k] = c));
      out.push(
        Array.from(L, (c) => c ?? " ")
          .join("")
          .trimEnd(),
      );
    }
  }
  return out;
}

/* Proporcionální písmo: vodorovnou polohu písmen odhadneme podle šířek podobného písma. */
let pen;
function letters(r) {
  pen ??= document.createElement("canvas").getContext("2d");
  pen.font = "20px sans-serif";
  const out = [];
  for (const i of r.i) {
    const last = out.at(-1);
    if (last && i.x - last.end > r.h * 0.18 && last.c !== " ") out.push({ c: " ", x: last.end, end: i.x });
    const full = pen.measureText(i.s).width || 1;
    let s = "";
    for (const c of i.s) {
      const x = i.x + (pen.measureText(s).width / full) * i.w;
      s += c;
      out.push({ c, x, end: i.x + (pen.measureText(s).width / full) * i.w });
    }
  }
  return out;
}

const rowText = (r) => (r.l ?? letters(r)).map((l) => l.c).join("");

function plainLines(pages) {
  const out = [];
  for (const p of pages) {
    const R = rows(p).map((r) => ({ ...r, l: letters(r) }));
    const gap = common(R.slice(1).map((r, i) => Math.round(r.y - R[i].y))) || 0;
    R.forEach((r, k) => {
      if (k && r.y - R[k - 1].y > Math.max(gap, r.h) * 1.55) out.push("");
      const next = R[k + 1];
      if (!isCL(rowText(r)) || !next || isCL(rowText(next)) || next.y - r.y > r.h * 3)
        return out.push(rowText(r).trimEnd());
      let line = "";
      for (const m of rowText(r).matchAll(/\S+/g)) {
        const x = r.l[m.index].x;
        let col = next.l.findIndex((l) => l.end > x + 0.5);
        if (col < 0) col = next.l.length + Math.round((x - (next.l.at(-1)?.end || 0)) / (r.h * 0.5));
        line = line.padEnd(Math.max(col, line ? line.length + 1 : 0)) + m[0];
      }
      out.push(line);
    });
  }
  return out;
}

const clean = (s) => s.replace(/\s+/g, " ").trim();
const letterKey = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
const fromName = (f) => {
  const p = f
    .replace(/\.pdf$/i, "")
    .replace(/\s*\(\d+\)$/, "")
    .replace(/_/g, " ")
    .split(/\s+-\s+/)
    .filter((s) => !/^(official|chords|tabs?|akordy)\b/i.test(s.trim()));
  return p.length > 1 ? { a: clean(p[0]), t: clean(p[1]) } : { t: clean(p[0] || ""), a: "" };
};
const fromMeta = (m) => {
  m = m.replace(/(?:\s*tabs?)?\s*@\s*ultimate.*$/i, "");
  const r = /^(.+?)\s+(?:chords|akordy|tabs?)\b.*?\s(?:[–-]|by)\s+(.+)$/i.exec(m);
  return r ? { t: clean(r[1]), a: clean(r[2].split(/\s[–|@-]\s/)[0]) } : null;
};

/* Bez nadpisů částí poznáme přehled akordů podle toho, že se v něm žádný akord neopakuje. */
function dropChordList(L) {
  const seen = new Set();
  let cut = 0;
  for (let i = 0; i < L.length; i++) {
    if (!L[i].trim()) continue;
    const c = L[i].trim().split(/\s+/);
    if (!isCL(L[i]) || c.some((x) => seen.has(x))) break;
    c.forEach((x) => seen.add(x));
    if (!L[i + 1]?.trim() || isCL(L[i + 1])) cut = i + 1;
  }
  return L.slice(cut);
}

function toSong(pages, fileName, meta) {
  const mono = pages.flat().filter((i) => i.mono);
  const isExport = mono.length > 5 && mono.length > pages.flat().length * 0.3;
  if (!isExport) {
    const m = fromMeta(meta) || fromName(fileName);
    // Nadpis stránky už máme v názvu, do textu písničky nepatří.
    const L = plainLines(pages);
    const same = (l) => [m.t, m.a, `${m.t} ${m.a}`, `${m.a} ${m.t}`].some((x) => x && letterKey(x) === letterKey(l));
    while (L.length && (!L[0].trim() || same(L[0]))) L.shift();
    return { ...m, x: tidy(L.join("\n")).trim(), draft: true };
  }
  const head = rows(pages[0].filter((i) => !i.mono)).map((r) => clean(rowText(r)));
  const by = head.findIndex((l) => /\b(chords|tabs?|ukulele)\s+by\b/i.test(l));
  let who = null;
  if (by >= 0) {
    const m = /^(.*?)\s*(?:ukulele\s+)?(?:chords|tabs?|ukulele)\s+by\s*(.*)$/i.exec(head.slice(0, by + 1).join(" "));
    who = { t: m[1], a: m[2] || head[by + 1] || "" };
  }
  who ??= fromMeta(meta) || fromName(fileName);
  const song = { ...who };
  const field = (k) => head.map((l) => new RegExp("^" + k + ":\\s*(.+)$", "i").exec(l)?.[1]).find(Boolean);
  const capo = parseInt(field("Capo"), 10);
  if (capo) song.capo = capo;
  const key = field("Key");
  if (key) song.key = key;
  const tu = field("Tuning");
  if (tu && !/^E A D G B E\b/.test(tu)) song.tu = tu;

  let L = monoLines(pages);
  const first = L.findIndex((l) => /^\s*\[/.test(l));
  if (first > 0) {
    // Úvodní povídání autora zůstane jako poznámka, přehledy akordů appka nepotřebuje.
    const n = L.slice(0, first).filter(
      (l) => l.trim() && !isCL(l) && !isTab(l) && !/-{4}/.test(l) && !/^[\W_]+$|^\s*https?:\S+$/.test(l),
    );
    if (n.length) song.n = clean(n.join(" "));
    L = L.slice(first);
  } else if (first < 0 && by >= 0) L = dropChordList(L);
  song.x = L.join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/^\n+/, "")
    .trimEnd();
  if (!song.x) throw Error("V PDF jsem nenašel text písničky.");
  return song;
}
