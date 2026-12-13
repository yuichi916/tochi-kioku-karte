// 静的 JSON を読む。一度読んだものは覚えておく。
import { createEdits } from "./edits.js";

const cache = new Map();

function getJSON(path) {
  if (!cache.has(path)) {
    const p = fetch(path, { cache: "no-cache" }).then((r) => {
      if (!r.ok) throw new Error(`${path} を読めませんでした（${r.status}）`);
      return r.json();
    });
    p.catch(() => cache.delete(path));
    cache.set(path, p);
  }
  return cache.get(path);
}

export const loadIndex = () => getJSON("data/index.json");
export const loadPattern = (id) => getJSON(`data/p/${encodeURIComponent(id)}.json`);
export const loadStops = () => getJSON("data/stops.json");
export const loadTrips = () => getJSON("data/trips.json");
export const loadMeta = () => getJSON("data/meta.json");
export const loadOverview = () => getJSON("data/overview.json");

let edits = null;
export function getEdits() {
  if (!edits) {
    let storage;
    try {
      storage = window.localStorage;
      storage.getItem("kukan.probe");
    } catch {
      const m = new Map();
      storage = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
    }
    edits = createEdits(storage);
  }
  return edits;
}
