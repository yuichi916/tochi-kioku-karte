// 現場の直し（どの逃げる先を選ぶか・ひとことメモ）を、端末の中だけに保存する。
// 外へは送らない。書き出したファイルを、ほかの端末で読み込んで共有する。

const STORE_KEY = "kukan.edits.v1";
const VERSION = 1;
const NOTE_MAX = 200;
const KEY_RE = /^(.+)#(\d+)$/;

export function segKey(patternId, i) {
  return `${patternId}#${i}`;
}

// 逃げる先を、順番でなく「どこか」で覚える（作り直しで候補の並びが変わっても、同じ場所を指すため）
export function candRef(c) {
  if (!c || typeof c.name !== "string" || typeof c.lon !== "number" || typeof c.lat !== "number") return null;
  return { name: c.name, lon: Math.round(c.lon * 1e5) / 1e5, lat: Math.round(c.lat * 1e5) / 1e5 };
}

const NEAR_DEG = 0.0003; // 約 30m
const samePlace = (c, p) => c.name === p.name && Math.abs(c.lon - p.lon) < NEAR_DEG && Math.abs(c.lat - p.lat) < NEAR_DEG;

// 直しを今のデータの区間に当てる。{ idx: 使う候補の番号, stale: 前のデータで決めた場所がもう無いか }
export function resolveEdit(edit, seg) {
  const cands = (seg && seg.cands) || [];
  if (!edit) return { idx: 0, stale: false };
  if (edit.pick && cands.length && typeof cands[0].name === "string") {
    const k = cands.findIndex((c) => samePlace(c, edit.pick));
    return k >= 0 ? { idx: k, stale: false } : { idx: 0, stale: true };
  }
  const c = edit.choice ?? 0;
  if (c < cands.length || c === 0) return { idx: c < cands.length ? c : 0, stale: false };
  return { idx: 0, stale: true };
}

function validPick(p) {
  return p === undefined || p === null || (typeof p === "object" && typeof p.name === "string" && p.name.length <= NOTE_MAX
    && Number.isFinite(p.lon) && Number.isFinite(p.lat));
}

function validEdit(e) {
  if (!e || typeof e !== "object") return false;
  if ("choice" in e && !(Number.isInteger(e.choice) && e.choice >= 0 && e.choice <= 2)) return false;
  if ("note" in e && !(typeof e.note === "string" && e.note.length <= NOTE_MAX)) return false;
  if (!validPick(e.pick)) return false;
  return true;
}

export function createEdits(storage) {
  let edits = {};
  try {
    const saved = JSON.parse(storage.getItem(STORE_KEY) || "null");
    if (saved && saved.version === VERSION && saved.edits && typeof saved.edits === "object") edits = saved.edits;
  } catch {
    edits = {};
  }

  const save = () => storage.setItem(STORE_KEY, JSON.stringify({ version: VERSION, edits }));
  const touch = (key) => (edits[key] = edits[key] || { choice: 0, note: "" });

  return {
    get: (key) => edits[key] || null,
    setChoice(key, idx, cand) {
      if (!(Number.isInteger(idx) && idx >= 0 && idx <= 2)) return;
      const e = touch(key);
      e.choice = idx;
      const ref = candRef(cand);
      if (ref) e.pick = ref;
      save();
    },
    // cand：注記を書いたときに選ばれていた逃げる先（作り直しで変わったら、注記にしるしをつけるため）
    setNote(key, text, cand) {
      const e = touch(key);
      e.note = String(text).slice(0, NOTE_MAX);
      const ref = candRef(cand);
      if (ref) e.pick = ref;
      save();
    },
    all: () => ({ ...edits }),
    exportJSON: () => JSON.stringify({ version: VERSION, edits }, null, 1),
    importJSON(text) {
      let data;
      try {
        data = JSON.parse(text);
      } catch {
        return { ok: false, count: 0, error: "ファイルを読めませんでした（JSON ではありません）" };
      }
      if (!data || data.version !== VERSION || !data.edits || typeof data.edits !== "object") {
        return { ok: false, count: 0, error: "このサイトの直しのファイルではないか、版が違います" };
      }
      const entries = Object.entries(data.edits);
      const bad = entries.find(([k, e]) => typeof k !== "string" || !validEdit(e));
      if (bad) return { ok: false, count: 0, error: `読めない直しがあります（${bad[0]}）。何も取り込んでいません` };
      for (const [k, e] of entries) edits[k] = { choice: e.choice ?? 0, note: e.note ?? "", ...(e.pick ? { pick: candRef(e.pick) } : {}) };
      save();
      return { ok: true, count: entries.length };
    },
  };
}

export function applicable(editsAll, patterns) {
  const use = {};
  let skipped = 0;
  for (const [key, edit] of Object.entries(editsAll)) {
    const m = KEY_RE.exec(key);
    const seg = m && patterns[m[1]] ? patterns[m[1]].segments[Number(m[2])] : null;
    if (!seg || resolveEdit(edit, seg).stale) {
      skipped += 1;
      continue;
    }
    use[key] = edit;
  }
  return { use, skipped };
}
