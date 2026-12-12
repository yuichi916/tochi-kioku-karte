// 現場の直し（どの逃げる先を選ぶか・ひとことメモ）を、端末の中だけに保存する。
// 外へは送らない。書き出したファイルを、ほかの端末で読み込んで共有する。

const STORE_KEY = "kukan.edits.v1";
const VERSION = 1;
const NOTE_MAX = 200;
const KEY_RE = /^(.+)#(\d+)$/;

export function segKey(patternId, i) {
  return `${patternId}#${i}`;
}

function validEdit(e) {
  if (!e || typeof e !== "object") return false;
  if ("choice" in e && !(Number.isInteger(e.choice) && e.choice >= 0 && e.choice <= 2)) return false;
  if ("note" in e && !(typeof e.note === "string" && e.note.length <= NOTE_MAX)) return false;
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
    setChoice(key, idx) {
      if (!(Number.isInteger(idx) && idx >= 0 && idx <= 2)) return;
      touch(key).choice = idx;
      save();
    },
    setNote(key, text) {
      touch(key).note = String(text).slice(0, NOTE_MAX);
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
      for (const [k, e] of entries) edits[k] = { choice: e.choice ?? 0, note: e.note ?? "" };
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
    if (!seg || (edit.choice ?? 0) >= (seg.cands || []).length) {
      skipped += 1;
      continue;
    }
    use[key] = edit;
  }
  return { use, skipped };
}
