import { test } from "node:test";
import assert from "node:assert/strict";
import { segKey, createEdits, applicable } from "../../../docs/kukan/js/edits.js";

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
