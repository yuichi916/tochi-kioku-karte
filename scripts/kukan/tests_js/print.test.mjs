import { test } from "node:test";
import assert from "node:assert/strict";
import { printFooter, groupByPlace, stopSheetRows, CONTACT_URL } from "../../../docs/kukan/js/print.js";
import { DEFAULTS } from "../../../docs/kukan/js/calc.js";

const META_FIXTURE = {
  built_at: "2026-12-12",
  sources: [
    { name: "とさでん交通 路線バス GTFS", version: "有効期間 2026-12-01〜2027-09-30" },
    { name: "国土数値情報 津波浸水想定データ（A40）高知県", version: "2016年度版（高知県の平成24年の想定）" },
  ],
  arrival: { source: "内閣府 南海トラフの巨大地震モデル・被害想定手法検討会（令和7年3月）市町村別一覧表" },
};

test("footer never uses forecast words and names sources", () => {
  const f = printFooter(META_FIXTURE, DEFAULTS);
  assert.ok(!/警報|予報/.test(f));
  assert.match(f, /とさでん交通/); assert.match(f, /南海トラフの巨大地震モデル・被害想定手法検討会/);
  assert.match(f, /準備の時間 5分/);
  assert.ok(f.includes(CONTACT_URL));
});

test("consecutive segments with the same place are grouped for the in-bus sheet", () => {
  const segs = [{ i: 0 }, { i: 1 }, { i: 2 }, { i: 3 }];
  const picks = [{ id: "s1" }, { id: "s1" }, null, { id: "s2" }];
  assert.deepEqual(groupByPlace(segs, picks).map((g) => [g.a, g.b, g.cand && g.cand.id]), [[0, 1, "s1"], [2, 2, null], [3, 3, "s2"]]);
});

test("different dry-ground places are not merged on the bus notice", () => {
  const o = (lon, bearing) => ({ kind: "outside", id: "outside", name: "浸水想定区域の外", lon, lat: 33.56, bearing });
  const segs = [{}, {}, {}];
  // 古いデータでは id がみな "outside"。場所が違えば別の項目にする
  assert.equal(groupByPlace(segs, [o(133.50, "北"), o(133.52, "北"), o(133.52, "北")]).length, 2);
});

test("the same place in a different direction is a new item", () => {
  // バスが避難場所の横を通り過ぎると、前の区間は「北」、後の区間は「南」になる
  const sh = (bearing) => ({ kind: "shelter", id: "s1", name: "中学校", lon: 133.5, lat: 33.56, bearing });
  assert.equal(groupByPlace([{}, {}, {}], [sh("北"), sh("北"), sh("南")]).length, 2);
});

test("stop sheet rows are judged even when the stop itself is dry", () => {
  const sheet = { depth: null, arrival_min: 10, cands: [
    { kind: "outside", id: "o1_2", name: "浸水想定区域の外", dist_m: 30, bearing: "北", lon: 133.5, lat: 33.56 },
    { kind: "shelter", id: "s1", name: "中学校", dist_m: 600, bearing: "東", lon: 133.51, lat: 33.56 }] };
  const rows = stopSheetRows(sheet, DEFAULTS);
  assert.deepEqual(rows.map((r) => r.x.status), ["tight", "late"]);
  assert.equal(rows[1].x.cand.name, "中学校");
  assert.deepEqual(stopSheetRows({ depth: "x", arrival_min: 10, cands: [] }, DEFAULTS).map((r) => r.x.status), ["nocand"]);
});
