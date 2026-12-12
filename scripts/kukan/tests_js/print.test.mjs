import { test } from "node:test";
import assert from "node:assert/strict";
import { printFooter, stopRows, groupByPlace, CONTACT_URL } from "../../../docs/kukan/js/print.js";
import { DEFAULTS } from "../../../docs/kukan/js/calc.js";

const META_FIXTURE = {
  built_at: "2026-12-12",
  sources: [
    { name: "とさでん交通 路線バス GTFS", version: "有効期間 2026-12-01〜2027-09-30" },
    { name: "国土数値情報 津波浸水想定データ（A40）高知県", version: "2016年度版（高知県の平成24年の想定）" },
  ],
  arrival: { source: "内閣府 南海トラフの巨大地震モデル・被害想定手法検討会（令和7年3月）市町村別一覧表" },
};

const PATTERNS_FIXTURE = {
  "bus-1": { id: "bus-1", segments: [{ i: 0, cands: [] }] },
  "bus-2": { id: "bus-2", segments: [0, 1, 2, 3].map((i) => ({ i, cands: [] })) },
};

test("footer never uses forecast words and names sources", () => {
  const f = printFooter(META_FIXTURE, DEFAULTS);
  assert.ok(!/警報|予報/.test(f));
  assert.match(f, /とさでん交通/); assert.match(f, /南海トラフの巨大地震モデル・被害想定手法検討会/);
  assert.match(f, /準備の時間 5分/);
  assert.ok(f.includes(CONTACT_URL));
});

test("stop rows pick one segment per pattern", () => {
  const rows = stopRows({ S1: { at: [{ p: "bus-1", seg: 0 }, { p: "bus-2", seg: 3 }] } }, "S1", PATTERNS_FIXTURE);
  assert.deepEqual(rows.map(r => r.pattern.id), ["bus-1", "bus-2"]);
  assert.equal(rows[1].seg.i, 3);
});

test("stop rows skip patterns that are not loaded and repeated patterns", () => {
  const rows = stopRows({ S1: { at: [{ p: "bus-1", seg: 0 }, { p: "bus-1", seg: 0 }, { p: "bus-9", seg: 0 }] } }, "S1", PATTERNS_FIXTURE);
  assert.deepEqual(rows.map(r => r.pattern.id), ["bus-1"]);
  assert.deepEqual(stopRows({}, "S9", PATTERNS_FIXTURE), []);
});

test("consecutive segments with the same place are grouped for the in-bus sheet", () => {
  const segs = [{ i: 0 }, { i: 1 }, { i: 2 }, { i: 3 }];
  const picks = [{ id: "s1" }, { id: "s1" }, null, { id: "s2" }];
  assert.deepEqual(groupByPlace(segs, picks).map((g) => [g.a, g.b, g.cand && g.cand.id]), [[0, 1, "s1"], [2, 2, null], [3, 3, "s2"]]);
});
