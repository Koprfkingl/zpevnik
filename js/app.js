// Obrazovky a ovládání zpěvníku. Hudební logika je v music.js, ukládání v store.js, čtení PDF v import-pdf.js.
import {
  esc,
  strip,
  opts,
  N,
  CR,
  pc,
  note,
  chord,
  isCL,
  parse,
  drawLine,
  tidy,
  guess,
  shape,
  missingStarts,
} from "./music.js";
import { load, putSong, dropSong, saveState, flush, onSaveError } from "./store.js";

const $ = (i) => document.getElementById(i);
const S = {
  fs: 18,
  theme: "auto",
  h: false,
  chords: true,
  mode: "auto",
  tr: {},
  lang: {},
  tm: {},
  pl: [],
  last: null,
  backup: 0,
};
let songs = [],
  cur = null,
  plOpen = -1,
  plEdit = false;
const save = () => saveState(S);
const all = () => songs;
const get = (id) => songs.find((s) => s.id === id);
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const put = (s) => {
  s.l = guess(s.x);
  const i = songs.findIndex((x) => x.id === s.id);
  if (i < 0) songs.push(s);
  else songs[i] = s;
  const { fromPl, ...rec } = s;
  putSong(rec);
};
/* České a slovenské písničky podle textu, S.lang drží ruční opravy. */
const isCz = (s) => S.lang[s.id] ?? ["cs", "sk"].includes(s.l);

/* ---- seznam ---- */
const count = (n) => (n === 1 ? "1 písnička" : n > 1 && n < 5 ? n + " písničky" : n + " písniček");
function list() {
  const A = all(),
    q = strip($("q").value.trim());
  $("chips").hidden = !A.length;
  $("chips").innerHTML = [
    `<button class="chip" data-pl="-1" aria-pressed="${plOpen === -1}">Všechny</button>`,
    `<button class="chip" data-pl="-2" aria-pressed="${plOpen === -2}">České a slovenské</button>`,
    ...S.pl.map((p, i) => `<button class="chip" data-pl="${i}" aria-pressed="${plOpen === i}">${esc(p.n)}</button>`),
    '<button class="chip" data-pl="new">+ Playlist</button>',
  ].join("");
  if (!A.length) {
    $("list").innerHTML =
      `<div class="empty"><h3>Zatím tu nic není</h3><p>Písničky zůstávají jen v tomhle zařízení. Nikdo jiný je neuvidí.</p>${iosTab ? "<p><b>Na iPhonu začni tímhle:</b> v Safari dej Sdílet, Přidat na plochu a písničky nahraj až v appce z plochy. Safari by je jinak mohl po čase smazat.</p>" : ""}<button class="big" data-act="file">Nahrát písničky ze souborů</button><button class="big alt" data-act="find">Najít písničku na internetu</button><button class="big alt" data-act="write">Napsat nebo vložit text</button>${canInstall() ? '<button class="big alt" data-act="install">Přidat appku na plochu</button>' : ""}</div>`;
    return;
  }
  const row = (s, i) => {
    let hit = "";
    if (q && s.x && !strip(s.t + " " + s.a).includes(q)) {
      const l = s.x.split("\n").find((l) => strip(l).includes(q) && !isCL(l));
      if (l) hit = `<span class="hit">„${esc(l.trim())}“</span>`;
    }
    const ed = plEdit && plOpen >= 0 && !q;
    return `<div class="row"><button class="song" data-id="${esc(s.id)}"><span><b>${esc(s.t)}</b><small>${esc(s.a)}</small>${hit}</span><em>${s.capo ? "kapo " + s.capo : ""}</em></button>${ed ? `<button class="ic" data-mv="${i}" aria-label="Posunout výš"><svg class="i" viewBox="0 0 24 24"><path d="M12 19V5M6 11l6-6 6 6"/></svg></button><button class="ic" data-rm="${i}" aria-label="Odebrat z playlistu"><svg class="i" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>` : ""}</div>`;
  };
  let h = "";
  if (plOpen >= 0 && !q) {
    const p = S.pl[plOpen],
      r = p.s.map(get).filter(Boolean);
    h =
      `<div class="row"><h3 style="flex:1;padding-bottom:12px">${count(r.length)}</h3><button data-act="pledit" style="padding:0 16px;font-weight:600;color:var(--act)">${plEdit ? "Hotovo" : "Upravit"}</button></div>` +
      (r.map(row).join("") ||
        '<div class="empty"><p>Playlist je prázdný. Otevři písničku a přidej ji přes tři tečky.</p></div>') +
      (plEdit
        ? '<div style="padding:0 16px"><button class="big alt" data-act="plname">Přejmenovat playlist</button><button class="big alt" data-act="pldel">Smazat playlist</button></div>'
        : "");
  } else {
    const cz = plOpen === -2 && !q,
      f = A.filter((s) => (cz ? isCz(s) : !q || strip(s.t + " " + s.a + " " + (s.x || "")).includes(q))).sort((a, b) =>
        a.t.localeCompare(b.t, "cs"),
      );
    h =
      (f.length ? `<h3>${count(f.length)}${cz ? ", plní se samo podle jazyka" : ""}</h3>` + f.map(row).join("") : "") ||
      '<div class="empty"><h3>Nic jsem nenašel</h3><p>Zkus jiné slovo, háčky a čárky psát nemusíš.</p><button class="big" data-act="find">Najít na internetu</button></div>';
  }
  $("list").innerHTML = h;
}

/* ---- písnička a autoscroll ---- */
let R = [],
  TM,
  pos = 0,
  playing = false,
  IN = 0,
  G = [],
  gp = null,
  W = 0,
  waiting = false,
  shownS = -1,
  held = false,
  anchor = 0,
  T = 0,
  Y = [],
  last = 0,
  lastScroll = 0,
  shown = -1,
  raf = 0;
const READ = 0.34,
  sc = $("sc");
const weight = (r) =>
  r.k === "sec"
    ? 0.12
    : r.k === "wait"
      ? 1.3
      : r.k === "tab"
        ? 1.6
        : r.k === "only"
          ? Math.max(0.6, (r.c.match(/\S+/g) || []).filter((x) => CR.test(x)).length * 0.42)
          : Math.min(1.7, Math.max(0.6, r.t.trim().length / 36));
const BASE = 4.6;
/* Každá písnička má předehru: buď ji má v textu, nebo dostane řádek, na kterém text čeká. */
function intro() {
  const s2 = R.findIndex((r, i) => i && r.k === "sec");
  if (R[0]?.k === "sec" && R[0].n === "Předehra" && s2 > 0) IN = s2;
  else {
    R.unshift({ k: "sec", n: "Předehra" }, { k: "wait", t0: 1 });
    IN = 2;
  }
  /* Místa beze zpěvu: předehra a každá mezihra nebo sólo. Sousední se spojí. Prázdné sólo dostane řádek, na kterém text čeká. */
  G = [{ a: 0, b: IN, key: "intro" }];
  const end = (i) => {
    let j = i + 1;
    while (j < R.length && R[j].k !== "sec") j++;
    return j;
  };
  for (let i = IN; i < R.length;) {
    if (R[i].k !== "sec") {
      i++;
      continue;
    }
    let e = end(i);
    if (/^(Mezihra|Sólo)/.test(R[i].n) && !R.slice(i + 1, e).some((x) => x.k === "ln" && /[a-zà-ž]{3}/i.test(x.t))) {
      if (e === i + 1) {
        R.splice(e, 0, { k: "wait", n0: 1 });
        e++;
      }
      const l = G.at(-1);
      if (l.b === i && l.a >= IN) l.b = e;
      else G.push({ a: i, b: e });
    }
    i = e;
  }
  G = G.filter((g) => g.b < R.length);
  for (const g of G)
    g.key =
      g.key ||
      R.slice(g.a, g.b)
        .map((x) => x.n || (x.c || "").trim().replace(/\s+/g, " ") || x.k)
        .join("/");
}
const first = (b = IN) => (R[b] && R[b].k === "sec" && R[b + 1] ? b + 1 : b);
const gapAt = (p) => G.find((g) => p >= g.a && p < g.b) || null,
  known = (g) => (g.a === 0 ? TM.i : TM.g?.[g.a]);
function timing() {
  const o = S.tm[cur.id];
  if (o && o.d.length === R.length && (o.i || o.w || o.p || o.k.some(Boolean))) TM = o;
  else TM = { d: R.map((r) => +(weight(r) * BASE).toFixed(2)), k: R.map(() => 0) };
  R.forEach((r, i) => {
    if (r.k === "sec" && (!R[i + 1] || R[i + 1].k === "sec") && !TM.k[i]) TM.d[i] = TM.d[i] < 2 ? 6 : TM.d[i];
  });
}
const keep = () => {
  S.tm[cur.id] = TM;
  save();
};
const span = (a, b) => {
  let s = 0;
  for (let i = Math.floor(a); i < b && i < R.length; i++) s += TM.d[i] * (Math.min(b, i + 1) - Math.max(a, i));
  return s;
};
const mmss = (s) => Math.floor(s / 60) + ":" + String(Math.round(s % 60) % 60).padStart(2, "0");
const total = () => span(0, R.length);
function open(id, fromPl) {
  const s = get(id);
  if (!s) return;
  cur = s;
  cur.fromPl = fromPl;
  R = parse(s.x);
  intro();
  timing();
  pos = 0;
  stop();
  anchor = 0;
  T = 0;
  $("vl").hidden = true;
  $("vs").hidden = false;
  $("toast").hidden = true;
  draw();
  sc.scrollTop = 0;
  paint();
  S.last = id;
  save();
  awake(true);
  sync();
}
function draw() {
  const k = S.tr[cur.id] || 0,
    p = cur.fromPl >= 0 ? S.pl[cur.fromPl] : null;
  $("st").textContent = cur.t;
  $("sa").textContent =
    cur.a +
    (cur.capo ? " · kapo " + cur.capo : "") +
    (k ? ` · ${k > 0 ? "+" : "−"}${Math.abs(k)} půltón${Math.abs(k) > 4 ? "ů" : Math.abs(k) > 1 ? "y" : ""}` : "");
  const nx = p && get(p.s[p.s.indexOf(cur.id) + 1]);
  sc.className = S.chords ? "" : "nochords";
  sc.style.setProperty("--fs", S.fs + "px");
  sc.innerHTML =
    (cur.n ? `<div class="note">${esc(cur.n)}</div>` : "") +
    R.map((r, i) =>
      r.k === "sec"
        ? `<div class="sec" data-r="${i}">${esc(r.n)}</div>`
        : r.k === "wait"
          ? `<div class="ln wait" data-r="${i}">${r.t0 ? "Hraj předehru" : "Hraj, zatím se nezpívá"}</div>`
          : r.k === "tab"
            ? `<div class="ln" data-r="${i}"><pre class="tab">${esc(r.b.join("\n"))}</pre></div>`
            : `<div class="ln${r.k === "only" ? " only" : ""}" data-r="${i}">${drawLine(r, k)}</div>`,
    ).join("") +
    `<div class="endb">${nx ? `<button class="big" data-next="${esc(nx.id)}">Další v playlistu: ${esc(nx.t)}</button>` : p ? `<p>Konec playlistu ${esc(p.n)}.</p>` : ""}</div>`;
  shown = -1;
  measure();
  bar();
  paint();
}
function measure() {
  const R0 = sc.getBoundingClientRect().right - 4;
  [...sc.querySelectorAll(".z u")]
    .filter((u) => u.getBoundingClientRect().right > R0)
    .forEach((u) => u.parentNode.classList.remove("z"));
  Y = [...sc.querySelectorAll("[data-r]")].map((e) => e.offsetTop);
  const e = sc.querySelector(".endb");
  Y.push(e ? e.offsetTop : sc.scrollHeight);
}
const yOf = (p) => {
  const i = Math.min(R.length - 1, Math.floor(p));
  return Y[i] + (Y[i + 1] - Y[i]) * Math.min(1, p - i);
};
const pOf = (y) => {
  let i = 0;
  while (i < R.length - 1 && Y[i + 1] <= y) i++;
  return Math.min(R.length - 0.01, Math.max(0, i + (y - Y[i]) / Math.max(1, Y[i + 1] - Y[i])));
};
const maxY = () => Math.max(0, sc.scrollHeight - sc.clientHeight),
  goal = () => Math.min(maxY(), Math.max(0, yOf(pos) - sc.clientHeight * READ));
/* Která část textu se čte. Nahoře a dole se text nehýbe, posouvá se jen zvýrazněný řádek. */
const eye = () => {
  const t = sc.scrollTop,
    p = pOf(t + sc.clientHeight * READ);
  if (maxY() < 3) return pos;
  return t < 3 ? Math.min(pos, p) : t > maxY() - 3 ? Math.max(pos, p) : p;
};
function paint(p = pos) {
  let i = Math.min(R.length - 1, Math.floor(p));
  if (R[i] && R[i].k === "sec" && R[i + 1]) i++;
  if (i !== shown) {
    sc.querySelector(".now")?.classList.remove("now");
    sc.querySelector(`.ln[data-r="${i}"]`)?.classList.add("now");
    shown = i;
  }
  $("pg").style.width = (span(0, p) / total()) * 100 + "%";
}
const scrollToPos = (smooth) => {
  const y = goal();
  if (smooth)
    sc.scrollTo({ top: y, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  else sc.scrollTop = y;
};
let glide = 0;
function tick(now) {
  if (!playing) return;
  const dt = Math.min(0.25, (now - last) / 1000);
  last = now;
  if (!gp) enter();
  if (gp) W += dt;
  T += dt;
  const g = gp;
  let left = dt;
  while (left > 0 && pos < R.length) {
    const i = Math.floor(pos),
      d = TM.d[i],
      rest = (i + 1 - pos) * d;
    if (rest > left) {
      pos += left / d;
      left = 0;
    } else {
      pos = i + 1;
      left -= rest;
    }
  }
  if (g) {
    if (waiting) pos = Math.min(pos, g.b - 0.02);
    if (pos >= g.b) {
      gp = null;
      anchor = pos = first(g.b);
      T = 0;
      glide = 0.6;
      bar();
    } else {
      const n = Math.ceil(span(pos, g.b));
      if (n !== shownS) {
        shownS = n;
        bar();
      }
    }
  }
  if (held) {
    if (now - lastScroll > 280 && !finger) {
      if (!gp) {
        held = false;
        correct(eye());
      }
    } else if (!gp) paint(eye());
  } else {
    const y = goal();
    if (glide > 0) {
      glide -= dt;
      sc.scrollTop += (y - sc.scrollTop) * Math.min(1, dt * 9);
    } else sc.scrollTop = y;
    paint();
  }
  if (pos >= R.length) {
    stop();
    pos = R.length - 0.01;
    keep();
    toast("Konec. Tempo zůstává uložené pro příště.");
    return;
  }
  raf = requestAnimationFrame(tick);
}
function start() {
  if (pos >= R.length - 0.1) {
    pos = 0;
    scrollToPos();
  } else if (moved) pos = eye();
  moved = false;
  anchor = pos;
  T = 0;
  W = 0;
  shownS = -1;
  gp = null;
  waiting = false;
  const g = gapAt(pos);
  if (g) pos = g.a;
  enter();
  playing = true;
  held = false;
  finger = false;
  last = performance.now();
  bar();
  cancelAnimationFrame(raf);
  raf = requestAnimationFrame(tick);
}
/* Vstup do předehry, mezihry nebo sóla: neznámé čeká na zpěv, známé se rozjede samo. */
function enter() {
  gp = gapAt(pos);
  if (!gp) return;
  W = 0;
  shownS = -1;
  waiting = !known(gp) || !!TM.w;
  if (playing) bar();
}
function stop() {
  if (playing && gp) pos = gp.a;
  gp = null;
  playing = false;
  waiting = false;
  cancelAnimationFrame(raf);
  if (cur) bar();
}
/* Oprava: řádek p se hraje právě teď. Přepočítá úsek od poslední opravy a zatím neznámý zbytek. */
function correct(p) {
  const jump = Math.abs(p - pos) > 9 || G.some((g) => g.a >= anchor && g.b <= p),
    before = { ...TM, d: [...TM.d], k: [...TM.k] };
  if (!jump && T > 2.5 && p > anchor + 0.7) {
    const r = Math.min(2.6, Math.max(0.38, T / span(anchor, p)));
    if (Math.abs(r - 1) > 0.03) {
      const a = Math.floor(anchor),
        q = r ** Math.min(1, T / 20);
      for (let i = 0; i < R.length; i++) {
        if (i >= a && i < p) {
          TM.d[i] = +(TM.d[i] * r).toFixed(2);
          TM.k[i] = 1;
        } else if (i >= p && !TM.k[i]) TM.d[i] = +(TM.d[i] * q).toFixed(2);
      }
      keep();
      const pr = Math.round(Math.abs(1 / r - 1) * 100);
      toast(`Zapamatováno: ${r > 1 ? "pomaleji" : "rychleji"} o ${pr} %`, "Vrátit", () => {
        TM = before;
        keep();
        toast("Tempo je zpátky, jak bylo.");
      });
    }
  }
  pos = p;
  anchor = p;
  T = 0;
  glide = 0.6;
  paint();
}
/* Konec předehry: teď začínám zpívat. Délku předehry si appka zapamatuje. */
function sing(i = first(gp.b)) {
  const g = gp,
    near = i <= first(g.b) + 1;
  if (near) {
    const v = TM.d.slice(g.a, g.b),
      f = W / (v.reduce((x, y) => x + y, 0) || 1);
    TM.g = TM.g || {};
    /* Stejná mezihra jinde v písničce dostane stejnou délku, dokud ji nenaučíš jinak. */
    for (const h of G)
      if (h === g || (h.key === g.key && !known(h))) {
        for (let j = 0; j < v.length; j++) TM.d[h.a + j] = Math.max(0.02, +(v[j] * f).toFixed(3));
        if (h.a === 0) TM.i = 1;
        else TM.g[h.a] = 1;
      }
    keep();
  }
  gp = null;
  pos = i;
  anchor = i;
  T = 0;
  held = false;
  waiting = false;
  glide = 0.6;
  paint();
  bar();
  if (near)
    toast(
      TM.w
        ? "Jedeme."
        : `${g.a === 0 ? "Předehra" : R[g.a].n} má ${Math.max(1, Math.round(W))} s. Příště se text rozjede sám.`,
    );
}
/* Ťuknutí na řádek: "tady jsem". Když tam appka už je, nic se nemění. */
function here(i) {
  if (gp) {
    if (i >= gp.b) return sing(first(i));
    if (i >= gp.a || gp.a === 0) return;
    gp = null;
    waiting = false;
    correct(i + 0.3);
    bar();
    return;
  }
  if (Math.floor(pos) === i) {
    toast("Sedí, jedeme dál.");
    return;
  }
  correct(i + 0.3);
}
function nudge(d) {
  if (playing && gp) {
    if (d > 0) return sing();
    if (gp.a === 0) return;
    const a = gp.a;
    gp = null;
    waiting = false;
    correct(a - 0.7);
    bar();
    return;
  }
  let i = Math.floor(pos) + d;
  while (R[i] && R[i].k === "sec" && R[i + 1]) i += d > 0 ? 1 : -1;
  i = Math.max(0, Math.min(R.length - 1, i));
  if (playing) correct(i + 0.3);
  else {
    pos = i;
    scrollToPos(true);
    paint();
  }
}
function step(d) {
  const s = [];
  R.forEach((r, i) => {
    if (r.k === "sec" && R[i + 1]?.k !== "sec") s.push(i);
  });
  if (!s.length)
    R.forEach((r, i) => {
      if (i % 4 === 0) s.push(i);
    });
  if (s[0] !== 0) s.unshift(0);
  const t = d > 0 ? s.find((i) => i > pos + 0.5) : s.filter((i) => i < pos - 0.5).pop();
  if (t === undefined) {
    if (d > 0) {
      const n = sc.querySelector("[data-next]");
      n ? open(n.dataset.next, cur.fromPl) : toast("To je poslední část.");
    }
    return;
  }
  pos = t;
  scrollStep();
}
const scrollStep = () => {
  sc.scrollTo({ top: Math.max(0, Y[Math.floor(pos)] - 8), behavior: "smooth" });
  paint();
};
function bar() {
  const e = $("play");
  e.className = "play" + (playing ? " run" : "") + (playing && gp && S.mode !== "step" ? " sing" : "");
  const b = (a, t, s, c = "") => `<button data-b="${a}" class="${c}">${t}<small>${s}</small></button>`;
  e.innerHTML =
    S.mode === "step"
      ? b("s-", "Zpět", "o část") + b("s+", "Další část", "nebo pedál", "go") + b("tempo", "Posun", "po částech")
      : playing && gp
        ? b("stop", gp.a ? "Pauza" : "Zrušit", "") +
          b(
            "sing",
            gp.a ? "Zpívám dál" : "Začínám zpívat",
            waiting ? "text čeká" : `nebo sám za ${Math.max(0, shownS)} s`,
            "go",
          )
        : playing
          ? b("-", "Zpět", "o řádek") + b("stop", "Pauza", "", "go") + b("+", "Dál", "o řádek")
          : b("tempo", "Tempo", mmss(total())) +
            b(
              "go",
              pos >= R.length - 0.1 ? "Hrát znovu" : pos >= IN ? "Pokračovat" : "Hrát",
              TM.k.some(Boolean) ? "v naučeném tempu" : "",
              "go",
            ) +
            b("top", "Na začátek", "");
}
let finger = false,
  moved = false;
sc.addEventListener(
  "touchstart",
  () => {
    finger = true;
  },
  { passive: true },
);
sc.addEventListener(
  "touchmove",
  () => {
    if (!playing) moved = true;
    if (playing) {
      held = true;
      lastScroll = performance.now();
    }
  },
  { passive: true },
);
for (const t of ["touchend", "touchcancel"])
  sc.addEventListener(
    t,
    () => {
      finger = false;
      if (held) lastScroll = performance.now();
    },
    { passive: true },
  );
sc.addEventListener(
  "wheel",
  () => {
    if (!playing) moved = true;
    if (playing) {
      held = true;
      lastScroll = performance.now();
    }
  },
  { passive: true },
);
sc.addEventListener(
  "scroll",
  () => {
    if (held) lastScroll = performance.now();
  },
  { passive: true },
);
sc.addEventListener("click", (e) => {
  const n = e.target.closest("[data-next]");
  if (n) return open(n.dataset.next, cur.fromPl);
  const c = e.target.closest("u[data-c]"),
    r = e.target.closest("[data-r]");
  if (playing && r) {
    held = false;
    here(+r.dataset.r);
  } else if (c) dia(c.dataset.c);
  else if (!playing && r && S.mode !== "step") {
    pos = +r.dataset.r;
    moved = false;
    paint();
    bar();
  }
});
/* Kopírování z písničky: akordy na řádku nad textem, ne každé slovo zvlášť. */
sc.addEventListener("copy", (e) => {
  const s = getSelection();
  if (!s.rangeCount || !e.clipboardData) return;
  const g = s.getRangeAt(0),
    k = S.tr[cur.id] || 0,
    o = [];
  const row = [...sc.querySelectorAll("[data-r]")].filter((x) => g.intersectsNode(x));
  if (row.length < 2) return;
  const line = (c) => c.replace(/\S+/g, (t) => chord(t, k));
  for (const x of row) {
    const r = R[x.dataset.r];
    if (r.k === "wait" || (r.k === "sec" && R[+x.dataset.r + 1]?.t0)) continue;
    if (r.k === "sec") o.push("", "[" + r.n + "]");
    else if (r.k === "tab") o.push(...r.b);
    else {
      if (r.c) o.push(line(r.c));
      if (r.t) o.push(r.t);
    }
  }
  e.preventDefault();
  e.clipboardData.setData("text/plain", o.join("\n").trim());
});
$("play").addEventListener("click", (e) => {
  const a = e.target.closest("[data-b]")?.dataset.b;
  if (!a) return;
  ({
    "-": () => nudge(-1),
    "+": () => nudge(1),
    "s-": () => step(-1),
    "s+": () => step(1),
    go: start,
    stop,
    sing: () => sing(),
    tempo: tempoSheet,
    top: () => {
      pos = 0;
      moved = false;
      sc.scrollTo({ top: 0, behavior: "smooth" });
      paint();
      bar();
    },
  })[a]();
});
addEventListener("keydown", (e) => {
  if ($("vs").hidden || !$("shade").hidden || /INPUT|TEXTAREA/.test(e.target.tagName)) return;
  const k = e.key,
    f = ["PageDown", "ArrowDown", "ArrowRight"].includes(k),
    b = ["PageUp", "ArrowUp", "ArrowLeft"].includes(k);
  if (f || b) {
    e.preventDefault();
    S.mode === "step" ? step(f ? 1 : -1) : !playing && f && pos < IN ? start() : nudge(f ? 1 : -1);
  } else if (k === " " && e.target.tagName !== "BUTTON") {
    e.preventDefault();
    playing ? stop() : S.mode === "step" ? step(1) : start();
  }
});
new ResizeObserver(() => {
  if (cur && !$("vs").hidden) measure();
}).observe(sc);
document.fonts.ready.then(() => cur && measure());

/* ---- panely ---- */
let tt;
function toast(m, b, f) {
  const e = $("toast");
  e.innerHTML = `<span>${esc(m)}</span>${b ? `<button>${esc(b)}</button>` : ""}`;
  e.hidden = false;
  e.style.bottom = $("vs").hidden ? "16px" : "122px";
  if (b)
    e.querySelector("button").onclick = () => {
      e.hidden = true;
      f();
    };
  clearTimeout(tt);
  tt = setTimeout(() => (e.hidden = true), b ? 6000 : 3500);
}
function sheet(t, h, on) {
  $("sheet").oninput = null;
  $("sheet").innerHTML =
    `<header><h3>${esc(t)}</h3><button class="ic" data-x aria-label="Zavřít"><svg class="i" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></header>${h}`;
  $("shade").hidden = false;
  $("sheet").onclick = (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if ("x" in b.dataset) return close();
    on?.(b.dataset, b);
  };
  $("sheet").querySelector("[data-x]").focus({ preventScroll: true });
  sync();
}

const close = () => {
  $("shade").hidden = true;
  sync();
};
$("shade").onclick = (e) => {
  if (e.target === $("shade")) close();
};
addEventListener("keydown", (e) => {
  if (e.key === "Escape") close();
});
const seg = (n, o, v) =>
  `<div class="seg">${o.map(([k, t]) => `<button data-${n}="${k}" aria-pressed="${k === v}">${t}</button>`).join("")}</div>`;
const pm = (n, v, a, b) =>
  `<button class="sq" data-${n}="-1" aria-label="${a}">−</button><output>${v}</output><button class="sq" data-${n}="1" aria-label="${b}">+</button>`;
function lookSheet() {
  stop();
  const k = S.tr[cur.id] || 0;
  sheet(
    "Tónina a vzhled",
    `<div class="set"><span>Transpozice<small>půltóny, pamatuje si písnička</small></span>${pm("tr", k > 0 ? "+" + k : k, "O půltón níž", "O půltón výš")}</div>
 <div class="set"><span>Velikost písma</span>${pm("fs", S.fs, "Menší písmo", "Větší písmo")}</div>
 <div class="set"><span>Akordy</span>${seg(
   "ch",
   [
     ["1", "Ukázat"],
     ["0", "Skrýt"],
   ],
   S.chords ? "1" : "0",
 )}</div>
 <div class="set"><span>Režim</span>${seg(
   "th",
   [
     ["auto", "Auto"],
     ["light", "Den"],
     ["dark", "Noc"],
   ],
   S.theme,
 )}</div>
 <div class="set"><span>Značení</span>${seg(
   "h",
   [
     ["0", "B, Bb"],
     ["1", "H, B"],
   ],
   S.h ? "1" : "0",
 )}</div>`,
    (d) => {
      const i = Math.floor(pos);
      if (d.tr) S.tr[cur.id] = ((S.tr[cur.id] || 0) + +d.tr) % 12;
      if (d.fs) S.fs = Math.max(14, Math.min(34, S.fs + 2 * d.fs));
      if (d.ch) S.chords = d.ch === "1";
      if (d.th) {
        S.theme = d.th;
        theme();
      }
      if (d.h) S.h = opts.h = d.h === "1";
      save();
      draw();
      pos = i;
      scrollToPos();
      lookSheet();
    },
  );
}
let onward = false;
function parts() {
  const a = [];
  R.forEach((r, i) => {
    if (i >= IN && (r.k === "sec" || i === IN)) a.push({ n: r.k === "sec" ? r.n : "Text", a: i });
  });
  a.forEach((x, j) => (x.b = a[j + 1]?.a ?? R.length));
  return a;
}
function tempoSheet() {
  const kn = R.filter((r, i) => TM.k[i] && r.k !== "sec").length,
    n = R.filter((r, i) => i >= IN && r.k !== "sec").length,
    P = parts(),
    top = $("sheet").scrollTop;
  sheet(
    "Posouvání",
    `<div class="set"><span>Styl</span>${seg(
      "m",
      [
        ["auto", "Plynule"],
        ["step", "Po částech"],
      ],
      S.mode,
    )}</div>
 ${
   S.mode === "auto"
     ? `<div class="set"><span>Předehra a sóla<small>${TM.i ? "Předehra trvala " + Math.max(1, Math.round(span(0, IN))) + " s." : "Poprvé text počká vždycky."}</small></span>${seg(
         "w",
         [
           ["0", "Rozjet sám"],
           ["1", "Čekat na mě"],
         ],
         TM.w ? "1" : "0",
       )}</div>
 <div class="set"><span>Celá písnička<small>− pomaleji, + rychleji</small></span>${pm("len", mmss(total()), "Pomaleji", "Rychleji")}</div>
 <div class="set"><span>Tempo částí</span>${seg(
   "on",
   [
     ["0", "Jen tahle"],
     ["1", "Až do konce"],
   ],
   onward ? "1" : "0",
 )}</div>
 ${P.map(
   (x, j) =>
     `<div class="pt"><span>${esc(x.n)}</span><output>${mmss(span(x.a, x.b))}</output>${[
       [".5", "½×", "Poloviční tempo"],
       [".9", "−", "Pomaleji"],
       ["1.1", "+", "Rychleji"],
       ["2", "2×", "Dvojnásobné tempo"],
     ]
       .map(
         ([f, t, l]) => `<button class="sq" data-pt="${j}" data-f="${f}" aria-label="${esc(x.n)}: ${l}">${t}</button>`,
       )
       .join("")}</div>`,
 ).join("")}
 <p>${kn ? `Naučeno z tvých oprav: ${kn} z ${n} řádků.` : "Zatím je to odhad. Zpřesní se, jakmile při hraní ťukneš na řádek, který zpíváš."}</p>${kn || TM.i || TM.p ? '<button class="big alt" data-reset="1">Zapomenout naučené tempo i sóla</button>' : ""}`
     : "<p>Nic se nehýbe samo. Ťuknutí na velké tlačítko nebo sešlápnutí pedálu ukáže další sloku či refrén. Hodí se, když se na akci čeká na ostatní.</p>"
 }`,
    (d) => {
      const mul = (a, b, f) => {
        for (let i = a; i < b; i++) TM.d[i] = +(TM.d[i] / f).toFixed(3);
        TM.p = 1;
        keep();
      };
      if (d.m) {
        S.mode = d.m;
        save();
      }
      if (d.w) {
        TM.w = +d.w;
        keep();
      }
      if (d.on) onward = d.on === "1";
      if (d.len) mul(IN, R.length, d.len > 0 ? 1.04 : 1 / 1.04);
      if (d.pt) mul(P[d.pt].a, onward ? R.length : P[d.pt].b, +d.f === 0.9 ? 1 / 1.1 : +d.f);
      if (d.reset) {
        delete S.tm[cur.id];
        timing();
        save();
      }
      bar();
      paint();
      tempoSheet();
    },
  );
  $("sheet").scrollTop = top;
}
function moreSheet() {
  stop();
  sheet(
    cur.t,
    `<div class="set"><span>Skočit na</span></div><div class="wrapc">${R.map((r, i) => (r.k === "sec" ? `<button class="chip" data-go="${i}">${esc(r.n)}</button>` : "")).join("") || "<p>Tahle písnička nemá označené části.</p>"}</div>
 <div class="set"><span>Playlisty</span></div><div class="wrapc">${S.pl.map((p, i) => `<button class="chip" data-p="${i}" aria-pressed="${p.s.includes(cur.id)}">${esc(p.n)}</button>`).join("")}<button class="chip" data-cz="1" aria-pressed="${isCz(cur)}">České a slovenské</button><button class="chip" data-np="1">+ Nový</button></div>
 <button class="big alt" data-ed="1">Upravit text a akordy</button><button class="big alt" data-del="1">Smazat písničku</button>`,
    (d) => {
      if (d.go) {
        close();
        pos = +d.go;
        S.mode === "step" ? scrollStep() : scrollToPos(true);
        paint();
        bar();
      }
      if (d.p) {
        const p = S.pl[d.p],
          i = p.s.indexOf(cur.id);
        i < 0 ? p.s.push(cur.id) : p.s.splice(i, 1);
        save();
        moreSheet();
      }
      if (d.cz) {
        S.lang[cur.id] = !isCz(cur);
        save();
        moreSheet();
      }
      if (d.np) newPl(cur.id);
      if (d.ed) editSheet(cur);
      if (d.del) removeSong(cur);
    },
  );
}
function newPl(id) {
  sheet(
    "Nový playlist",
    `<label class="fld">Název<input id="pn" maxlength="40" placeholder="Třeba U ohně"></label><button class="big" data-ok="1">Vytvořit</button>`,
    (d) => {
      if (!d.ok) return;
      const n = $("pn").value.trim();
      if (!n) return $("pn").focus();
      S.pl.push({ n, s: id ? [id] : [] });
      save();
      close();
      if (!id) plOpen = S.pl.length - 1;
      list();
      toast("Playlist vytvořený.");
    },
  );
  $("pn").focus();
}
function addSheet() {
  sheet(
    "Přidat písničky",
    `<button class="big" data-n="1">Najít na internetu</button><button class="big alt" data-f="1">Vybrat soubory</button><button class="big alt" data-w="1">Napsat nebo vložit text</button><p>Soubory můžou být PDF s písničkami nebo záloha zpěvníku. ${ios ? "" : "Z prohlížeče v Androidu jde text i PDF poslat rovnou přes Sdílet."}</p>`,
    (d) => {
      if (d.f) {
        close();
        $("file").click();
      }
      if (d.w) editSheet();
      if (d.n) findSheet();
    },
  );
}
const SRC = [
  [
    "Ultimate Guitar",
    "nejvíc zahraničních",
    (q) => "https://www.ultimate-guitar.com/search.php?search_type=title&value=" + q,
  ],
  ["Kytary.cz", "české i zahraniční", (q, t) => "https://akordy.kytary.cz/songs?query=" + t],
  ["Supermusic", "české a slovenské", (q) => "https://www.google.com/search?q=site%3Asupermusic.cz+" + q],
  ["Písničky-akordy", "české", (q) => "https://www.google.com/search?q=site%3Apisnicky-akordy.cz+" + q],
  ["Celý internet", "Google", (q) => "https://www.google.com/search?q=" + q + "+akordy+chords"],
];
function findSheet(t = "") {
  const D = S.draft || {};
  if (t && t !== D.t) S.draft = { t, a: "", x: "" };
  const V = S.draft || { t: "", a: "" };
  sheet(
    "Najít na internetu",
    `<label class="fld">Název<input id="ft" value="${esc(V.t)}" placeholder="Třeba Nothing Else Matters"></label><label class="fld">Interpret, když ho víš<input id="fa" value="${esc(V.a)}"></label><p id="fd" hidden></p><div id="fl"></div><p id="fh">Na stránce označ text i s akordy, začni už řádkem s akordy. ${ios ? "Pak ho zkopíruj a vrať se sem." : "Pak dej Sdílet a vyber Zpěvník, nebo text zkopíruj a vrať se sem."}</p><button class="big" data-ok="1">Mám zkopírováno, vložit</button>`,
    (d) => {
      if (!d.ok) return;
      if (!$("ft").value.trim()) return $("ft").focus();
      editSheet();
      $("ex").focus();
    },
  );
  const up = () => {
    const t = $("ft").value.trim(),
      a = $("fa").value.trim(),
      q = encodeURIComponent((a + " " + t).trim());
    S.draft = { t, a, x: t === S.draft?.t ? S.draft.x : "" };
    save();
    $("fl").innerHTML = t
      ? SRC.map(
          ([n, w, f]) =>
            `<a class="src" target="_blank" rel="noopener noreferrer" href="${esc(f(q, encodeURIComponent(t)))}">${esc(n)}<small>${esc(w)}</small></a>`,
        ).join("")
      : "";
    $("fh").hidden = !t;
    const e = t && all().find((s) => strip(s.t) === strip(t));
    $("fd").hidden = !e;
    if (e) $("fd").textContent = `Pozor, ${e.t} (${e.a}) už v repertoáru máš.`;
  };
  $("sheet").oninput = () => {
    if ($("ft")) up();
  };
  up();
  if (!V.t) $("ft").focus();
}
function editSheet(s) {
  const D = s || S.draft || { t: "", a: "", x: "" };
  sheet(
    s ? "Upravit písničku" : "Nová písnička",
    `<label class="fld">Název<input id="et" value="${esc(D.t)}"></label><label class="fld">Interpret<input id="ea" value="${esc(D.a)}"></label><label class="fld">Text, akordy na řádku nad ním<textarea id="ex" spellcheck="false" placeholder="[Verse 1]&#10;G          C&#10;První řádek textu"></textarea></label><button class="big" data-ok="1">Uložit</button>`,
    (d) => {
      if (!d.ok) return;
      const v = { t: $("et").value.trim(), a: $("ea").value.trim(), x: s ? $("ex").value : tidy($("ex").value) };
      if (!v.t || !v.x.trim()) return $(v.t ? "ex" : "et").focus();
      const o = s ? Object.assign(s, v) : { id: newId(), ...v };
      put(o);
      if (!s) delete S.draft;
      save();
      close();
      list();
      open(o.id, s?.fromPl);
      const m = !s && missingStarts(v.x);
      if (m) toast(`Pozor, u ${m} částí chybí akordy nad prvním řádkem. Asi se nezkopírovaly.`);
      else if (!s && isCz(o)) toast("Uloženo a přidáno do Českých a slovenských.");
    },
  );
  $("ex").value = D.x;
  if (!s)
    $("sheet").oninput = () => {
      if (!$("ex")) return;
      S.draft = { t: $("et").value, a: $("ea").value, x: $("ex").value };
      save();
    };
  else $("sheet").oninput = null;
}
function setSheet() {
  sheet(
    "Nastavení",
    `<div class="set"><span>Režim</span>${seg(
      "th",
      [
        ["auto", "Auto"],
        ["light", "Den"],
        ["dark", "Noc"],
      ],
      S.theme,
    )}</div>
 <div class="set"><span>Značení akordů</span>${seg(
   "h",
   [
     ["0", "B, Bb"],
     ["1", "H, B"],
   ],
   S.h ? "1" : "0",
 )}</div>
 <div class="set"><span>Záloha<small>Všechny písničky, playlisty a naučené tempo v jednom souboru. Nahraješ ho i do jiného zařízení. ${S.backup ? "Poslední záloha: " + new Date(S.backup).toLocaleDateString("cs") + "." : "Zatím žádná není."}</small></span></div>
 <button class="big" data-bk="1"${songs.length ? "" : " disabled"}>Uložit zálohu</button><button class="big alt" data-f="1">Nahrát zálohu nebo písničky</button>
 ${canInstall() ? '<button class="big alt" data-in="1">Přidat appku na plochu</button>' : ""}
 <p>${count(songs.length)} v tomhle zařízení. Nic se nikam neposílá.</p>`,
    (d) => {
      if (d.th) {
        S.theme = d.th;
        theme();
        save();
        setSheet();
      }
      if (d.h) {
        S.h = opts.h = d.h === "1";
        save();
        setSheet();
      }
      if (d.bk) backup();
      if (d.f) {
        close();
        $("file").click();
      }
      if (d.in) install();
    },
  );
}

function dia(raw) {
  const k = S.tr[cur.id] || 0,
    m = CR.exec(raw);
  if (!m) return;
  const sharp = (n) => N[(pc(n) + k + 120) % 12];
  const base = sharp(m[2]) + m[3],
    full = base + (m[4] ? "/" + sharp(m[4]) : "");
  let f = shape(full),
    nt = "";
  if (!f && m[4]) {
    f = shape(base);
    nt = `Hmat je pro ${chord(m[2] + m[3], k)}, v basu má znít ${note(m[4], k)}.`;
  }
  let h = "<p>Hmat pro tenhle akord zatím nemám.</p>";
  if (f) {
    const fr = f.filter((x) => x > 0),
      mx = Math.max(...fr, 1),
      lo = mx <= 4 ? 1 : Math.min(...fr);
    let g = "";
    for (let i = 0; i < 6; i++) g += `<path d="M${30 + i * 26} 30V160"/>`;
    for (let i = 0; i < 6; i++)
      g += `<path d="M30 ${30 + i * 26}H160" ${i === 0 && lo === 1 ? 'stroke-width="6"' : ""}/>`;
    g =
      `<g stroke="currentColor" stroke-width="1.6">${g}</g>` +
      f
        .map((x, i) =>
          x > 0
            ? `<circle cx="${30 + i * 26}" cy="${43 + (x - lo) * 26}" r="10" fill="var(--act)"/>`
            : `<text x="${30 + i * 26}" y="19" text-anchor="middle" font-size="16" fill="currentColor">${x < 0 ? "×" : "○"}</text>`,
        )
        .join("") +
      (lo > 1 ? `<text x="20" y="48" text-anchor="end" font-size="16" fill="currentColor">${lo}.</text>` : "");
    h = `<svg class="dia" viewBox="0 0 180 170" role="img" aria-label="Hmat ${esc(chord(raw, k))}">${g}</svg>${nt ? `<p>${esc(nt)}</p>` : ""}`;
  }
  sheet(chord(raw, k).replace(/[()*]/g, ""), h);
}

/* ---- mazání ---- */
function forget(id) {
  songs = songs.filter((s) => s.id !== id);
  dropSong(id);
}
function removeSong(s) {
  const pl = JSON.stringify(S.pl);
  forget(s.id);
  for (const p of S.pl) p.s = p.s.filter((i) => i !== s.id);
  save();
  close();
  toList();
  toast(`${s.t} je smazaná.`, "Vrátit", () => {
    put(s);
    S.pl = JSON.parse(pl);
    save();
    list();
  });
}

/* ---- soubory, sdílení, záloha ---- */
const same = (a, b) =>
  strip(a.t + "|" + a.a).replace(/[^a-z0-9|]/g, "") === strip(b.t + "|" + b.a).replace(/[^a-z0-9|]/g, "");
function backup() {
  const f = new Blob(
      [
        JSON.stringify({
          app: "zpevnik",
          v: 1,
          songs: songs.map(({ fromPl, ...s }) => s),
          state: { ...S, draft: undefined, last: null },
        }),
      ],
      { type: "application/json" },
    ),
    a = document.createElement("a"),
    d = new Date();
  a.href = URL.createObjectURL(f);
  a.download = `zpevnik-zaloha-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  S.backup = Date.now();
  save();
  close();
  toast("Záloha je uložená ve Stažených souborech.");
}
const okSong = (s) => s && typeof s.t === "string" && typeof s.x === "string" && s.x.trim();
/* Ze zálohy se písničky přidají, stejné se přepíšou. Playlisty, tóniny a tempo se převezmou. */
function restore(j) {
  if (j?.app !== "zpevnik" || !Array.isArray(j.songs)) throw Error("Tohle není záloha zpěvníku.");
  const map = {},
    was = songs.length,
    st = j.state || {};
  let n = 0;
  for (const s of j.songs.filter(okSong)) {
    const old = songs.find((x) => same(x, s)),
      id = old?.id || newId();
    map[s.id] = id;
    const o = { id, t: s.t, a: String(s.a || ""), x: s.x };
    for (const k of ["n", "key", "tu"]) if (typeof s[k] === "string") o[k] = s[k];
    if (+s.capo) o.capo = +s.capo;
    put(o);
    n++;
  }
  for (const k of ["tr", "lang"])
    for (const i in st[k] || {}) if (map[i]) S[k][map[i]] = k === "tr" ? +st[k][i] || 0 : !!st[k][i];
  for (const i in st.tm || {}) {
    const t = st.tm[i];
    if (map[i] && Array.isArray(t?.d) && Array.isArray(t.k) && t.d.every((x) => x > 0 && x < 1e4)) S.tm[map[i]] = t;
  }
  for (const p of Array.isArray(st.pl) ? st.pl : []) {
    if (typeof p?.n !== "string" || !Array.isArray(p.s)) continue;
    const ids = p.s.map((i) => map[i]).filter(Boolean),
      o = S.pl.find((x) => x.n === p.n);
    if (o) o.s = [...new Set([...o.s, ...ids])];
    else S.pl.push({ n: p.n, s: ids });
  }
  if (!was) {
    for (const k of ["fs", "theme", "h", "chords", "mode"]) if (typeof st[k] === typeof S[k]) S[k] = st[k];
    opts.h = S.h;
    theme();
  }
  save();
  return n;
}
let busy = false;
async function files(list0) {
  const F = [...list0];
  if (!F.length || busy) return;
  busy = true;
  const got = [],
    bad = [];
  let restored = 0;
  try {
    for (const [i, f] of F.entries()) {
      if (F.length > 1) sheet("Nahrávám", `<p>${i + 1} z ${F.length}: ${esc(f.name)}</p>`);
      try {
        const head = new Uint8Array(await f.slice(0, 5).arrayBuffer()),
          pdf = String.fromCharCode(...head).startsWith("%PDF");
        if (pdf) {
          const { readPdf } = await import("./import-pdf.js");
          got.push(await readPdf(await f.arrayBuffer(), f.name));
        } else {
          const t = await f.text();
          if (t.trimStart().startsWith("{")) restored += restore(JSON.parse(t));
          else got.push({ t: f.name.replace(/\.[^.]+$/, ""), a: "", x: tidy(t), draft: true });
        }
      } catch (e) {
        bad.push([f.name, e instanceof SyntaxError ? "Soubor je poškozený." : e.message]);
      }
    }
  } finally {
    busy = false;
  }
  close();
  list();
  finish(got, bad, restored);
}
function finish(got, bad, restored) {
  /* Jediná písnička bez jistého názvu se nejdřív ukáže k doplnění. */
  if (got.length === 1 && got[0].draft && !bad.length) {
    S.draft = { t: got[0].t, a: got[0].a, x: got[0].x };
    save();
    return editSheet();
  }
  /* Stejný text podruhé je omyl a vynechá se, na jinou verzi se zeptáme. */
  const dup = [],
    uniq = [],
    flat = (s) => s.x.replace(/\s+/g, " ").trim();
  for (const { draft: _, ...s } of got) {
    const mine = [...songs, ...uniq, ...dup].filter((x) => same(x, s));
    if (mine.some((x) => flat(x) === flat(s))) continue;
    (mine.length ? dup : uniq).push(s);
  }
  for (const s of uniq) put({ id: newId(), ...s });
  const skip = got.length - uniq.length - dup.length;
  list();
  if (!dup.length && !bad.length) {
    const n = uniq.length + restored;
    return toast(
      n
        ? `Hotovo, nahráno: ${count(n)}.${skip ? ` Podruhé jsem nepřidal: ${count(skip)}.` : ""}`
        : "Tyhle písničky už máš.",
    );
  }
  sheet(
    "Nahrávání skončilo",
    `<p>Nahráno: ${count(uniq.length + restored)}.</p>${bad.length ? `<p>Tyhle soubory se přečíst nepodařilo:</p><ul class="imp">${bad.map(([n, m]) => `<li>${esc(n)}<small>${esc(m)}</small></li>`).join("")}</ul>` : ""}${dup.length ? `<p>Tyhle už máš, ale v jiné verzi:</p><ul class="imp">${dup.map((s) => `<li>${esc(s.t)}<small>${esc(s.a)}</small></li>`).join("")}</ul><button class="big" data-r="keep">Nechat moje</button><button class="big alt" data-r="over">Nahradit novými</button><button class="big alt" data-r="both">Nechat obě verze</button>` : ""}`,
    (d) => {
      if (!d.r) return;
      for (const s of dup) {
        const o = songs.find((x) => same(x, s));
        if (d.r === "over") put({ ...s, id: o.id });
        if (d.r === "both") {
          let n = 2;
          while (songs.some((x) => same(x, { ...s, t: `${s.t} (${n})` }))) n++;
          put({ id: newId(), ...s, t: `${s.t} (${n})` });
        }
      }
      close();
      list();
      toast("Hotovo.");
    },
  );
}
/* Android: text nebo soubor poslaný přes Sdílet. Service worker ho odloží do cache, tady se vyzvedne. */
async function shared() {
  if (!new URLSearchParams(location.search).has("sdileno")) return;
  history.replaceState(null, "", "./");
  const c = await caches.open("zpevnik-sdileni"),
    F = [];
  let T = null;
  for (const q of await c.keys()) {
    const r = await c.match(q);
    if (q.url.endsWith("/text")) T = await r.json();
    else F.push(new File([await r.blob()], decodeURIComponent(r.headers.get("x-name") || "soubor")));
    await c.delete(q);
  }
  if (F.length) return files(F);
  if (!T) return;
  const x = tidy(T.text || ""),
    m = /^(.+?)\s+(?:chords|akordy)\b.*?(?:\s[–-]\s|\sby\s)([^|–-]+)/i.exec(T.title || "");
  S.draft = { t: m ? m[1].trim() : S.draft?.t || "", a: m ? m[2].trim() : S.draft?.a || "", x };
  save();
  editSheet();
  if (!x) toast("Dorazil jen odkaz. Na stránce nejdřív označ text s akordy a sdílej ten.");
}

/* ---- instalace, displej, tlačítko Zpět ---- */
let prompt0 = null;
const canInstall = () => !!prompt0;
/* iPhone a iPad: instaluje se ručně, appka na ploše má vlastní úložiště a Sdílet do ní nejde. */
const ios =
  /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.platform) && navigator.maxTouchPoints > 1);
const iosTab = ios && !matchMedia("(display-mode: standalone)").matches && !navigator.standalone;
async function install() {
  const p = prompt0;
  prompt0 = null;
  close();
  await p?.prompt();
  list();
}
addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  prompt0 = e;
  if (!songs.length) list();
});
let lock = null,
  want = false;
async function awake(on) {
  want = on;
  if (!on) {
    lock?.release().catch(() => {});
    lock = null;
    return;
  }
  if (lock && !lock.released) return;
  try {
    lock = await navigator.wakeLock?.request("screen");
  } catch {
    /* displej může zhasnout, nic víc */
  }
}
addEventListener("visibilitychange", () => {
  if (document.hidden) {
    if (playing) stop();
    flush();
  } else if (want) awake(true);
});
addEventListener("pagehide", flush);
/* Systémové Zpět zavře panel, potom písničku, a teprve pak appku. V historii je proto nejvýš jeden krok navíc. */
let marked = false,
  ignore = false,
  st0 = 0;
function sync() {
  clearTimeout(st0);
  st0 = setTimeout(() => {
    const need = !!cur || !$("shade").hidden;
    if (need && !marked) {
      history.pushState({ z: 1 }, "");
      marked = true;
    } else if (!need && marked) {
      marked = false;
      ignore = true;
      history.back();
    }
  });
}
addEventListener("popstate", () => {
  if (ignore) {
    ignore = false;
    return;
  }
  marked = false;
  if (!$("shade").hidden) close();
  else if (cur) toList();
  sync();
});

/* ---- obsluha ---- */
const theme = () => {
  const r = document.documentElement;
  S.theme === "auto" ? delete r.dataset.theme : (r.dataset.theme = S.theme);
};
function toList() {
  stop();
  cur = null;
  awake(false);
  $("vs").hidden = true;
  $("vl").hidden = false;
  S.last = null;
  save();
  $("toast").hidden = true;
  list();
  sync();
}
$("q").oninput = list;
$("badd").onclick = addSheet;
$("bset").onclick = setSheet;
$("baa").onclick = lookSheet;
$("bmore").onclick = moreSheet;
$("back").onclick = toList;
$("file").onchange = (e) => {
  const f = [...e.target.files];
  e.target.value = "";
  files(f);
};
$("chips").onclick = (e) => {
  const p = e.target.closest("[data-pl]")?.dataset.pl;
  if (p === undefined) return;
  if (p === "new") return newPl();
  plOpen = +p;
  plEdit = false;
  $("q").value = "";
  list();
};
$("list").onclick = (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  const d = b.dataset,
    p = S.pl[plOpen];
  if (d.id) return open(d.id, $("q").value ? -1 : plOpen);
  ({
    file: () => $("file").click(),
    write: () => editSheet(),
    find: () => findSheet($("q").value.trim()),
    install,
    pledit: () => {
      plEdit = !plEdit;
      list();
    },
    plname: () => renamePl(p),
    pldel: () => {
      const i = plOpen;
      S.pl.splice(i, 1);
      plOpen = -1;
      plEdit = false;
      save();
      list();
      toast("Playlist je smazaný, písničky zůstaly.", "Vrátit", () => {
        S.pl.splice(i, 0, p);
        save();
        list();
      });
    },
  })[d.act]?.();
  if (d.mv > 0) {
    const i = +d.mv;
    [p.s[i - 1], p.s[i]] = [p.s[i], p.s[i - 1]];
    save();
    list();
  }
  if (d.rm) {
    p.s.splice(+d.rm, 1);
    save();
    list();
  }
};
function renamePl(p) {
  sheet(
    "Přejmenovat playlist",
    `<label class="fld">Název<input id="pn" maxlength="40" value="${esc(p.n)}"></label><button class="big" data-ok="1">Uložit</button>`,
    (d) => {
      const n = $("pn").value.trim();
      if (!d.ok || !n) return;
      p.n = n;
      save();
      close();
      list();
    },
  );
  $("pn").focus();
}
addEventListener("dragover", (e) => e.preventDefault());
addEventListener("drop", (e) => {
  e.preventDefault();
  files(e.dataTransfer.files);
});

onSaveError(() => toast("Uložení se nepovedlo. Zkontroluj volné místo v telefonu a radši ulož zálohu."));
const db = await load();
songs = db.songs;
Object.assign(S, db.state);
opts.h = S.h;
theme();
list();
if (S.last && get(S.last)) open(S.last, -1);
if (songs.length) navigator.storage?.persist?.();
if ("serviceWorker" in navigator) {
  const had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register("sw.js").then((r) => {
    const ready = (w) => {
      if (had && w) toast("Je tu nová verze appky.", "Zapnout", () => w.postMessage("zapnout"));
    };
    if (r.waiting) ready(r.waiting);
    r.addEventListener("updatefound", () => {
      const w = r.installing;
      w.addEventListener("statechange", () => {
        if (w.state === "installed") ready(w);
      });
    });
  });
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (had) flush().then(() => location.reload());
  });
}
await shared();
