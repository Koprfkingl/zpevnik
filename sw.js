// Offline provoz: celá appka leží v cache. Verzi a seznam souborů doplňuje tools/verze.mjs.
const VERSION = "75a1bdf77bfc";
const FILES = [
  "./",
  "manifest.webmanifest",
  "css/app.css",
  "js/app.js",
  "js/import-pdf.js",
  "js/music.js",
  "js/store.js",
  "fonts/mono-latin-ext.woff2",
  "fonts/mono-latin.woff2",
  "fonts/next-latin-ext.woff2",
  "fonts/next-latin.woff2",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/icon-maska.png",
  "icons/icon.svg",
  "vendor/pdfjs/pdf.min.mjs",
  "vendor/pdfjs/pdf.worker.min.mjs",
];
const CACHE = "zpevnik-app-" + VERSION;
const SHARE = "zpevnik-sdileni";

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: "reload" })))));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys()) if (k.startsWith("zpevnik-app-") && k !== CACHE) await caches.delete(k);
      await self.clients.claim();
    })(),
  );
});
self.addEventListener("message", (e) => {
  if (e.data === "zapnout") self.skipWaiting();
});

self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin || !u.href.startsWith(self.registration.scope)) return;
  if (e.request.method === "POST" && u.pathname.endsWith("/sdilet")) return e.respondWith(receive(e.request));
  if (e.request.method !== "GET") return;
  e.respondWith(
    (async () => {
      const c = await caches.open(CACHE);
      const hit = await c.match(e.request.mode === "navigate" ? "./" : e.request, {
        ignoreSearch: true,
      });
      return hit || fetch(e.request);
    })(),
  );
});

// Sdílení z Androidu: obsah se odloží do cache a vyzvedne si ho stránka. Nikam se neposílá.
async function receive(request) {
  try {
    const d = await request.formData(),
      c = await caches.open(SHARE);
    for (const k of await c.keys()) await c.delete(k);
    let i = 0;
    for (const f of d.getAll("soubory"))
      if (f.size)
        await c.put("./sdileno/" + i++, new Response(f, { headers: { "x-name": encodeURIComponent(f.name) } }));
    const g = (k) => String(d.get(k) || "");
    await c.put("./sdileno/text", new Response(JSON.stringify({ title: g("title"), text: g("text"), url: g("url") })));
  } catch {
    return Response.redirect("./", 303);
  }
  return Response.redirect("./?sdileno=1", 303);
}
