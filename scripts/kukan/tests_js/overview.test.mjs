import { test } from "node:test";
import assert from "node:assert/strict";
import { segmentWorst, patternSegments, routeCode, routeName, destShort, originLabel, shareCounts, matchPattern }
  from "../../../docs/kukan/js/overview.js";

const bus = { id: "bus-1", feed: "bus", route_name: "パークタウン線", headsign: "N2;パークタウン（はりまや橋・知寄町二丁目・若松町 経由）" };
const tram = { id: "tram-1", feed: "tram", route_name: "とさでん路面電車", headsign: "桟橋車庫（はりまや橋 経由）" };

test("worst status wins and unknown patterns are skipped", () => {
  const st = { a: ["late", "tight"], b: ["tight", "ok"], c: ["nocand"] };
  assert.equal(segmentWorst([["a", 1], ["b", 0]], st), "tight");
  assert.equal(segmentWorst([["a", 0], ["c", 0]], st), "late");
  assert.equal(segmentWorst([["b", 1], ["c", 0]], st), "nocand");
  assert.equal(segmentWorst([["zzz", 0], ["a", 9]], st), "none");
});

test("pattern segments index keeps order", () => {
  const ov = { segments: [{ refs: [["a", 0], ["b", 0]] }, { refs: [["a", 1]] }] };
  assert.deepEqual(patternSegments(ov), { a: [0, 1], b: [0] });
});

test("route code, name and destination for bus and tram", () => {
  assert.equal(routeCode(bus), "N2");
  assert.equal(routeCode(tram), "電");
  assert.equal(routeCode({ feed: "bus", headsign: "行き先だけ" }), "");
  assert.equal(routeName(bus, {}), "パークタウン線");
  assert.equal(routeName({ feed: "bus", route_name: "" }, {}), "（名前なし）");
  assert.equal(routeName(tram, { route_id: "東西線上り_A" }), "路面電車 東西線");
  assert.equal(routeName(tram, { route_id: "南北線下り_A" }), "路面電車 南北線");
  assert.equal(routeName(tram, { route_id: "" }), "路面電車");
  assert.equal(routeName(tram, undefined), "路面電車");
  assert.equal(destShort(bus), "パークタウン");
  assert.equal(destShort(tram), "桟橋車庫");
});

test("origin tells look-alike routes apart", () => {
  assert.equal(originLabel({ first: "桟橋通五丁目", last: "桟橋通五丁目" }), "ひと回り");
  assert.equal(originLabel({ first: "高知駅前", last: "桟橋車庫前" }), "高知駅前から");
  assert.equal(originLabel(undefined), "");
});

test("share counts treat check as bad and skip dry", () => {
  assert.deepEqual(shareCounts(["late", "noarr", "tight", "ok", "none"]), { bad: 2, tight: 1, ok: 1 });
});

test("search ignores kana and width differences", () => {
  const info = { first: "高知駅前", last: "桟橋車庫前" };
  assert.ok(matchPattern(bus, {}, "ぱーくたうん"));
  assert.ok(matchPattern(bus, {}, "ｎ２"));
  assert.ok(matchPattern(tram, info, "高知駅"));
  assert.ok(matchPattern(tram, info, "   "));
  assert.ok(!matchPattern(bus, {}, "いの"));
});
