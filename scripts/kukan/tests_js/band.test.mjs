import { test } from "node:test";
import assert from "node:assert/strict";
import { bandStyle } from "../../../docs/kukan/js/band.js";
import { ledgerSummary, briefStatuses, signedMin } from "../../../docs/kukan/js/ledger.js";
import { DEFAULTS } from "../../../docs/kukan/js/calc.js";

test("band styles differ by line, not only by color", () => {
  const s = ["ok", "tight", "late", "nocand", "none"].map(bandStyle);
  const sig = s.map(x => `${x.width}/${x.dash ?? ""}`);
  assert.equal(new Set(sig).size, 5);
});

const index = { riders: { bus: { riders_per_trip: 12 } }, patterns: [
  { id: "bus-1", feed: "bus", trips_per_day: { weekday: 20 }, brief: [[10, [120], 2], [10, [900], 3], [null, [], 4]] },
  { id: "bus-2", feed: "bus", trips_per_day: { weekday: 5 }, brief: [[10, [60], 2]] } ] };

test("ledger summary counts late segments and riders", () => {
  const s = ledgerSummary(index, {}, DEFAULTS);
  assert.deepEqual(s.perPattern["bus-1"], { late: 1, tight: 1, nocand: 0, lateRunMin: 3 });
  assert.equal(s.ridersLateDaily, 20 * 12);
});

test("riders are null when the estimate is missing", () => {
  assert.equal(ledgerSummary({ ...index, riders: { bus: null, tram: null } }, {}, DEFAULTS).ridersLateDaily, null);
});

test("an edit that picks a farther place changes the status", () => {
  const idx = { riders: { bus: null }, patterns: [{ id: "bus-3", feed: "bus", trips_per_day: { weekday: 1 }, brief: [[10, [120, 600], 2]] }] };
  assert.deepEqual(briefStatuses(idx.patterns[0], {}, DEFAULTS), ["tight"]);
  assert.deepEqual(briefStatuses(idx.patterns[0], { "bus-3#0": { choice: 1 } }, DEFAULTS), ["late"]);
});

test("no-candidate segments count as late for run time", () => {
  const idx = { riders: { bus: null }, patterns: [{ id: "bus-4", feed: "bus", trips_per_day: { weekday: 1 }, brief: [[10, [], 4]] }] };
  assert.deepEqual(ledgerSummary(idx, {}, DEFAULTS).perPattern["bus-4"], { late: 0, tight: 0, nocand: 1, lateRunMin: 4 });
});

test("the shown margin never looks better than the judgment", () => {
  // 10 - (5 + 301m / 60) = -0.017 分は「間に合わない」。+0.0 と見せない
  assert.equal(signedMin(10 - (5 + 301 / 60)), "−0.1");
  assert.equal(signedMin(-1e-12), "−0.1");
  // 4.96 分は「余裕あり」(5 分以上) に届かないので、+5.0 と見せない
  assert.equal(signedMin(4.96), "+4.9");
  assert.equal(signedMin(0), "+0.0");
  assert.equal(signedMin(2.3), "+2.3");
  assert.equal(signedMin(-1.25), "−1.3");
});
