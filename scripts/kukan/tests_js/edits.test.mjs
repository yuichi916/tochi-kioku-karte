import { test } from "node:test";
import assert from "node:assert/strict";
import { segKey, createEdits, applicable, resolveEdit } from "../../../docs/kukan/js/edits.js";

const mem = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };

test("segKey", () => {
  assert.equal(segKey("bus-1", 3), "bus-1#3");
});

test("save and export round trip", () => {
  const a = createEdits(mem()); a.setChoice("bus-1#0", 2); a.setNote("bus-1#0", "歩道橋は使わない");
  const b = createEdits(mem());
  assert.deepEqual(b.importJSON(a.exportJSON()), { ok: true, count: 1 });
  assert.equal(b.get("bus-1#0").note, "歩道橋は使わない");
});

test("edits survive a reload from the same storage", () => {
  const s = mem();
  createEdits(s).setChoice("bus-1#0", 1);
  assert.equal(createEdits(s).get("bus-1#0").choice, 1);
});

test("reject bad import as a whole", () => {
  const e = createEdits(mem());
  const r = e.importJSON(JSON.stringify({ version: 1, edits: { "x#0": { choice: 5, note: "" } } }));
  assert.equal(r.ok, false); assert.equal(Object.keys(e.all()).length, 0);
});

test("reject wrong version, long note and broken JSON", () => {
  const e = createEdits(mem());
  assert.equal(e.importJSON(JSON.stringify({ version: 2, edits: {} })).ok, false);
  assert.equal(e.importJSON(JSON.stringify({ version: 1, edits: { "x#0": { choice: 0, note: "あ".repeat(201) } } })).ok, false);
  assert.equal(e.importJSON("{").ok, false);
  assert.equal(Object.keys(e.all()).length, 0);
});

test("import merges over current edits", () => {
  const e = createEdits(mem()); e.setChoice("a#0", 1);
  e.importJSON(JSON.stringify({ version: 1, edits: { "b#0": { choice: 2, note: "" } } }));
  assert.deepEqual(Object.keys(e.all()).sort(), ["a#0", "b#0"]);
});

test("stale edits are skipped and counted", () => {
  const pats = { "bus-1": { segments: [{ cands: [{}, {}] }] } };
  const r = applicable({ "bus-1#0": { choice: 1 }, "bus-1#5": { choice: 0 }, "bus-1#0x": { choice: 0 }, "bus-9#0": { choice: 0 } }, pats);
  assert.equal(Object.keys(r.use).length, 1); assert.equal(r.skipped, 3);
});

const place = (name, lon) => ({ name, lon, lat: 33.56, dist_m: 100, kind: "shelter" });

test("a choice follows its place when the candidates are reordered by a rebuild", () => {
  const e = createEdits(mem());
  e.setChoice("p#1", 1, place("中学校", 133.51));
  const seg = { cands: [place("小学校", 133.50), place("病院", 133.52), place("中学校", 133.51)] };
  assert.deepEqual(resolveEdit(e.get("p#1"), seg), { idx: 2, stale: false });
});

test("a choice whose place is gone is not silently re-pointed", () => {
  const e = createEdits(mem());
  e.setChoice("p#1", 1, place("中学校", 133.51));
  const seg = { cands: [place("小学校", 133.50), place("病院", 133.52)] };
  assert.deepEqual(resolveEdit(e.get("p#1"), seg), { idx: 0, stale: true });
  assert.equal(applicable(e.all(), { p: { segments: [{}, seg] } }).skipped, 1);
});

test("a note remembers which place it was written for", () => {
  const e = createEdits(mem());
  e.setNote("p#0", "裏の階段から", place("中学校", 133.51));
  assert.equal(resolveEdit(e.get("p#0"), { cands: [place("中学校", 133.51)] }).stale, false);
  assert.equal(resolveEdit(e.get("p#0"), { cands: [place("病院", 133.52)] }).stale, true);
});

test("old edits without a place keep their index when it is in range", () => {
  assert.deepEqual(resolveEdit({ choice: 1, note: "" }, { cands: [{ dist_m: 1 }, { dist_m: 2 }] }), { idx: 1, stale: false });
  assert.deepEqual(resolveEdit(null, { cands: [] }), { idx: 0, stale: false });
});

test("an exported place survives import", () => {
  const a = createEdits(mem());
  a.setChoice("p#1", 0, place("中学校", 133.51));
  const b = createEdits(mem());
  assert.equal(b.importJSON(a.exportJSON()).ok, true);
  assert.equal(b.get("p#1").pick.name, "中学校");
});
