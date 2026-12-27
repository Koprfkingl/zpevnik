// Hudební logika bez závislosti na stránce: akordy, rozbor textu, transpozice, jazyk, hmaty.
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
export const strip = (s) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
/* h: české značení H a B místo B a Bb */
export const opts = { h: false };
/* Jazyk podle běžných slov v textu, funguje i bez háčků a čárek. */
const LW = {
  cs: new Set(
    "jsem jsi jsou se si ze kdyz jen uz jak tak na je co by ale kdo pod do mi me te ti ma ja ty v pro kde nebo jako byl bylo at my za po".split(
      " ",
    ),
  ),
  sk: new Set(
    "som si sa ze ked len uz ako tak na je co by ale kto pod do mi ma ta ti ja ty v pre kde alebo bol bolo nech my za po sme nie".split(
      " ",
    ),
  ),
  en: new Set("the you and of in is it that for your with be was she he are but all this have when what".split(" ")),
};
const guess = (t) => {
  const v = t
      .split("\n")
      .filter((l) => !isCL(l))
      .join(" ")
      .replace(/\[[^\]]*\]/g, " ")
      .toLowerCase(),
    w = strip(v).match(/[a-z]+/g) || [],
    h = (x) => (v.match(x) || []).length,
    ex = { en: 0, cs: h(/[ěřůčšžýáíé]/g), sk: h(/[čšžýáíé]/g) + 2 * h(/[ľĺŕôä]/g) };
  let b = "",
    m = 2;
  for (const k in LW) {
    const n = w.filter((x) => LW[k].has(x)).length + ex[k];
    if (n > m) {
      m = n;
      b = k;
    }
  }
  return b;
};
/* ---- akordy ---- */
const N = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"],
  FL = { Db: 1, Eb: 3, Gb: 6, Ab: 8, Bb: 10, Cb: 11, Fb: 4, "E#": 5, "B#": 0, H: 11 };
const pc = (n) => (n in FL ? FL[n] : N.indexOf(n));
const CR =
  /^(\(?)([A-H][#b]?)((?:maj|min|mi|dim|aug|sus|add|m|M|\+|°|[#b]?\d+|\([^)]*\))*)(?:\/([A-H][#b]?))?(\)?\*?)$/;
const JUNK = /^(N\.?C\.?|x\d+|\d+x|\||\|\||\|:|:\||-|\.+|%|\*+|[()]|\(?\d*x\d*\)?)$/i;
const note = (n, k) => {
  const flat = /^[A-G]b$/.test(n),
    p = (pc(n) + k + 120) % 12;
  let r =
    k === 0 && n !== "H"
      ? n
      : flat || (k && (p === 10 || p === 3))
        ? { 1: "Db", 3: "Eb", 6: "Gb", 8: "Ab", 10: "Bb" }[p] || N[p]
        : N[p];
  if (opts.h) r = r === "B" ? "H" : r === "Bb" ? "B" : r;
  return r;
};
const chord = (t, k) => {
  const m = CR.exec(t);
  return m ? m[1] + note(m[2], k) + m[3] + (m[4] ? "/" + note(m[4], k) : "") + m[5] : t;
};
const isCL = (l) => {
  const t = l.trim().split(/\s+/);
  return l.trim() !== "" && t.every((x) => CR.test(x) || JUNK.test(x)) && t.some((x) => CR.test(x));
};
const isTab = (l) => /^\s*(?:[A-Ga-g][#b]?)?\s*\|[-\dhpbrx~\/\\(). |s]{6,}/.test(l);
const SEC = {
  verse: "sloka",
  chorus: "Refrén",
  intro: "Předehra",
  outro: "Dohra",
  interlude: "Mezihra",
  instrumental: "Mezihra",
  solo: "Sólo",
  bridge: "Bridge",
  "pre-chorus": "Předrefrén",
};
const secName = (s) => {
  const m = /^\[?\s*([a-z-]+)\s*(\d*)\s*\]?$/i.exec(s.trim()),
    k = m && SEC[m[1].toLowerCase()];
  if (!k) return s.replace(/[\[\]]/g, "");
  return m[1].toLowerCase() === "verse" ? (m[2] ? m[2] + ". sloka" : "Sloka") : k + (m[2] ? " " + m[2] : "");
};

/* Text bez nadpisů: části se poznají podle prázdných řádků, opakovaná část je refrén. a1 = nadpis doplnila appka. */
function auto(L) {
  if (L.some((l) => /^\s*\[[^\]]+\]\s*$/.test(l))) return L;
  let B = [[]];
  for (const l of L) l.trim() ? B.at(-1).push(l) : B.at(-1).length && B.push([]);
  B = B.filter((b) => b.length);
  if (B.length > 2 && B.filter((b) => b.length === 1).length > B.length * 0.6) return B.flat();
  if (B.length < 2) return L;
  const head = (b) => {
      const l = b.find((l) => !isCL(l) && !isTab(l));
      return l
        ? strip(l)
            .replace(/[^a-z]+/g, " ")
            .trim()
        : "";
    },
    H = B.map(head);
  let n = 0;
  return B.flatMap((b, i) => [
    "\u0001" +
      (!H[i] ? (i ? "Mezihra" : "Předehra") : H.filter((h) => h === H[i]).length > 1 ? "Refrén" : ++n + ". sloka"),
    ...b,
  ]);
}
/* Text písničky na řádky: {k:'sec'|'ln'|'only'|'tab', ...} */
function parse(x) {
  const L = auto(x.replace(/\t/g, "    ").split("\n")),
    R = [];
  for (let i = 0; i < L.length; i++) {
    const l = L[i].trimEnd();
    if (!l.trim()) continue;
    if (l[0] === "\u0001") {
      R.push({ k: "sec", n: l.slice(1), a1: 1 });
      continue;
    }
    if (/^\s*\[[^\]]+\]\s*$/.test(l)) {
      R.push({ k: "sec", n: secName(l) });
      continue;
    }
    const tabNext = isCL(l) && L[i + 1] !== undefined && isTab(L[i + 1]);
    if (isTab(l) || tabNext) {
      const b = [l];
      while (i + 1 < L.length && isTab(L[i + 1])) b.push(L[++i].trimEnd());
      R.push({ k: "tab", b });
      continue;
    }
    if (isCL(l)) {
      const n = (L[i + 1] || "").trimEnd();
      if (n.trim() && !isCL(n) && !isTab(n) && !/^\s*[\[\u0001]/.test(n)) {
        R.push({ k: "ln", c: l, t: n });
        i++;
      } else R.push({ k: "only", c: l });
      continue;
    }
    R.push({ k: "ln", c: "", t: l });
  }
  return R;
}
function drawLine(r, k) {
  if (r.k === "only")
    return r.c
      .trim()
      .split(/\s+/)
      .map((t) =>
        CR.test(t) ? `<span class="c"><u data-c="${esc(t)}">${esc(chord(t, k))}</u></span>` : `<i>${esc(t)}</i>`,
      )
      .join("");
  if (!r.c) return esc(r.t);
  const used = new Set(),
    cs = [...r.c.matchAll(/\S+/g)].map((m) => {
      let i = m.index;
      for (const j of [1, 2])
        if (r.t[i] === " " && r.t[i + j] && r.t[i + j] !== " " && r.t.slice(i, i + j).trim() === "") {
          i += j;
          break;
        }
      if (i > 0 && /^[.,!?;:…"]+(\s|$)/.test(r.t.slice(i)) && r.t[i - 1] !== " ")
        i += /^\S+/.exec(r.t.slice(i))[0].length;
      while (used.has(i)) i++;
      used.add(i);
      return [i, m[0]];
    }),
    len = Math.max(r.t.length, cs.at(-1)[0] + 1),
    t = r.t.padEnd(len),
    at = Object.fromEntries(cs);
  let h = "",
    w = "",
    p = 0;
  const piece = (a, b) => {
    const c = at[a];
    const nx = c && cs.find((x) => x[0] > a),
      room = (nx ? nx[0] : len + 9) - a;
    return `<span class="p"><span class="c${c && room >= c.length * 1.5 + 2 ? " z" : ""}">${c ? (CR.test(c) ? `<u data-c="${esc(c)}">${esc(chord(c, k))}</u>` : esc(c)) : ""}</span>${esc(t.slice(a, b)) || " "}</span>`;
  };
  for (let i = 1; i <= len; i++) {
    const ws = i < len && t[i - 1] === " " && t[i] !== " ",
      cut = i === len || ws || at[i] !== undefined;
    if (cut) {
      w += piece(p, i);
      p = i;
    }
    if (i === len || ws || (at[i] !== undefined && t[i - 1] === " ")) {
      h += `<span class="w">${w}</span>`;
      w = "";
    }
  }
  return h;
}

/* Úklid vloženého textu: akordy [Am] uvnitř textu dá nad řádek, „1.“ a „R:“ převede na nadpisy, zahodí patičky. */
function tidy(x) {
  x = x
    .replace(/\r/g, "")
    .replace(/\u00a0/g, " ")
    .replace(/\[\/?(ch|tab)\]/gi, "");
  const IN = /\[([^\]\s]+)\]/g,
    inl = [...x.matchAll(IN)].filter((m) => CR.test(m[1])).length > 2,
    M = [],
    O = [];
  for (let l of x.split("\n")) {
    l = l.trimEnd();
    if (/^\s*Page \d+\/\d+\s*$/i.test(l) || /^\s*https?:\/\/\S+\s*$/.test(l)) continue;
    if ((inl && !/^\s*\[[^\]]+\]\s*$/.test(l)) || (inl && CR.test(l.trim().slice(1, -1)))) {
      let c = "",
        t = "",
        p = 0;
      for (const m of l.matchAll(IN)) {
        if (!CR.test(m[1])) continue;
        t += l.slice(p, m.index);
        p = m.index + m[0].length;
        if (c.length >= t.length && c) t = t.trimEnd() === "" ? t.padEnd(c.length + 1) : t;
        c = c.padEnd(Math.max(t.length, c ? c.length + 1 : 0)) + m[1];
      }
      if (c) {
        t += l.slice(p);
        M.push(c);
        if (t.trim()) M.push(t);
        continue;
      }
    }
    M.push(l);
  }
  for (const l of M) {
    const h =
      /^(\s*)(?:(\d{1,2})[.)](?:\s*(?:sloka|slok[ay]|verse)\s*:?(?=\s|$))?|(R|Ref|Refr[eé]n|Chorus)\s*\d*\s*[:.])\s*/i.exec(
        l,
      );
    if (h && !isCL(l) && !isTab(l)) {
      const up = O.length && isCL(O.at(-1)) ? O.pop() : null,
        n = h[0].length,
        rest = l.slice(n);
      O.push("", h[2] ? `[Verse ${h[2]}]` : "[Chorus]");
      if (up !== null) O.push(up.slice(0, n).trim() ? up : up.slice(n));
      if (rest.trim()) O.push(up !== null && up.slice(0, n).trim() ? " ".repeat(n) + rest : rest);
      continue;
    }
    O.push(l);
  }
  return O.join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/* ---- hmaty ---- */
const OP = {
  C: "x32010",
  D: "xx0232",
  E: "022100",
  F: "133211",
  G: "320003",
  A: "x02220",
  Am: "x02210",
  Dm: "xx0231",
  Em: "022000",
  A7: "x02020",
  B7: "x21202",
  C7: "x32310",
  D7: "xx0212",
  E7: "020100",
  G7: "320001",
  Am7: "x02010",
  Dm7: "xx0211",
  Em7: "022030",
  Cadd9: "x32033",
  Dsus4: "xx0233",
  A7sus4: "x02030",
  Asus4: "x02230",
  Esus4: "022200",
  "A#dim": "x1232x",
  "G#dim": "xx6434",
  Dm6: "xx0201",
  "C/B": "x22010",
  "D/F#": "200232",
  "Am/E": "002210",
  "G/B": "x20033",
  "G/F#": "2x0033",
  "E/G#": "4x2400",
  "Bm/D": "xx0432",
  "Bm/C#": "x44432",
  "D/A": "x00232",
  "G/D": "xx0003",
  "G6/B": "x20030",
  "B/F#": "224442",
};
const SH = {
  "": ["022100", "x02220"],
  m: ["022000", "x02210"],
  7: ["020100", "x02020"],
  m7: ["020000", "x02010"],
  sus4: ["022200", "x02230"],
  "7sus4": ["020200", "x02030"],
  5: ["022xxx", "x022xx"],
  maj7: [null, "x02120"],
  sus2: [null, "x02200"],
  dim: [null, "x0121x"],
};
function shape(name) {
  name = name.replace(/^([A-H][#b]?)(?:min|mi)(?!n)/, "$1m");
  if (OP[name]) return OP[name].split("").map((c) => (c === "x" ? -1 : +c));
  const m = CR.exec(name),
    q = m[3];
  if (m[4] || !SH[q]) return null;
  const p = pc(m[2]);
  return SH[q]
    .map((s, i) => s && [(p - (i ? 9 : 4) + 12) % 12, s])
    .filter(Boolean)
    .sort((a, b) => a[0] - b[0])
    .map(([f, s]) => s.split("").map((c) => (c === "x" ? -1 : +c + f)))[0];
}

/* Části, kterým chybí akordy hned v prvním řádku, i když je zbytek písničky má. Typická chyba kopírování z webu. */
function missingStarts(x) {
  const R = parse(x);
  let n = 0,
    all = 0;
  R.forEach((r, i) => {
    if (r.k !== "sec" || R[i + 1]?.k !== "ln") return;
    all++;
    if (
      !R[i + 1].c &&
      R.slice(i + 2)
        .slice(0, 3)
        .some((q) => q.k === "ln" && q.c)
    )
      n++;
  });
  return all > 1 && n >= 2 ? n : 0;
}
export { N, CR, pc, note, chord, isCL, isTab, parse, drawLine, tidy, guess, shape, missingStarts };
