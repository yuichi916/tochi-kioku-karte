import { test } from "node:test";
import assert from "node:assert/strict";
import { walkMin, marginMin, classify, segmentStatus, DEFAULTS, STATUS_LABEL } from "../../../docs/kukan/js/calc.js";

test("walk and margin", () => {
  assert.equal(walkMin(600, 1.0), 10);
  assert.equal(marginMin(10, 5, 4), 1);
});

test("classify edges", () => {
  assert.equal(classify(5, DEFAULTS), "ok");
  assert.equal(classify(0, DEFAULTS), "tight");
  assert.equal(classify(-0.1, DEFAULTS), "late");
});

test("segment status", () => {
  assert.equal(segmentStatus({ arrival_min: null, cands: [] }, 0, DEFAULTS).status, "none");
  assert.equal(segmentStatus({ arrival_min: 10, cands: [] }, 0, DEFAULTS).status, "nocand");
  const seg = { arrival_min: 10, cands: [{ dist_m: 120 }, { dist_m: 400 }] };
  assert.equal(segmentStatus(seg, 0, DEFAULTS).status, "tight");   // 10 − (5 + 2) = 3
  assert.equal(segmentStatus(seg, 1, DEFAULTS).status, "late");    // 10 − (5 + 6.67) < 0
  assert.equal(segmentStatus(seg, 9, DEFAULTS).status, "tight");   // 範囲外は 0 番
  assert.equal(segmentStatus(seg, 0, { ...DEFAULTS, judgeSpeed: "slow" }).status, "tight"); // 10 − (5 + 4) = 1
});

test("every status has a label", () => {
  for (const s of ["none", "nocand", "ok", "tight", "late"]) assert.ok(STATUS_LABEL[s]);
});

test("an inundated segment without an arrival time is not shown as dry", () => {
  const seg = { depth: "2m以上 ～ 3m未満", arrival_min: null, cands: [{ dist_m: 100, name: "x" }] };
  const r = segmentStatus(seg, 0, DEFAULTS);
  assert.equal(r.status, "noarr");
  assert.match(STATUS_LABEL.noarr, /要確認/);
  assert.equal(r.cand.dist_m, 100);
  assert.equal(segmentStatus({ depth: null, arrival_min: null, cands: [] }, 0, DEFAULTS).status, "none");
});
