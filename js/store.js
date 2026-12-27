// Ukládání v zařízení (IndexedDB). Písničky i nastavení zůstávají jen v tomhle prohlížeči.
let db;
const done = (r) =>
  new Promise((ok, no) => {
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });

export async function load() {
  const o = indexedDB.open("zpevnik", 1);
  o.onupgradeneeded = () => {
    o.result.createObjectStore("songs", { keyPath: "id" });
    o.result.createObjectStore("kv");
  };
  db = await done(o);
  // Jiné okno chce novější verzi databáze: pustíme ji.
  db.onversionchange = () => db.close();
  const t = db.transaction(["songs", "kv"]);
  const [songs, state] = await Promise.all([
    done(t.objectStore("songs").getAll()),
    done(t.objectStore("kv").get("state")),
  ]);
  return { songs, state: state || {} };
}

// Zápisy se sbírají a ukládají najednou, aby autoscroll neběhal do databáze při každém klepnutí.
const songs = new Map();
let state = null,
  timer = 0,
  running = Promise.resolve(),
  onError = () => {};
export const onSaveError = (f) => (onError = f);

export const putSong = (s) => {
  songs.set(s.id, structuredClone(s));
  plan();
};
export const dropSong = (id) => {
  songs.set(id, null);
  plan();
};
export const saveState = (s) => {
  state = s;
  plan();
};
function plan() {
  clearTimeout(timer);
  timer = setTimeout(flush, 300);
}

export function flush() {
  clearTimeout(timer);
  if (!db || (!songs.size && !state)) return running;
  const batch = [...songs],
    st = state;
  songs.clear();
  state = null;
  const t = db.transaction(["songs", "kv"], "readwrite");
  for (const [id, s] of batch) s ? t.objectStore("songs").put(s) : t.objectStore("songs").delete(id);
  if (st) t.objectStore("kv").put(JSON.parse(JSON.stringify(st)), "state");
  running = new Promise((ok) => {
    t.oncomplete = () => ok();
    t.onabort = () => {
      // Nic se neztratí: neuložené změny zkusíme zapsat při dalším ukládání.
      for (const [id, s] of batch) if (!songs.has(id)) songs.set(id, s);
      state ??= st;
      onError(t.error);
      ok();
    };
  });
  return running;
}
