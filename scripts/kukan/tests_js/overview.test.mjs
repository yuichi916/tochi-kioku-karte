import { test } from "node:test";
import assert from "node:assert/strict";
import { segmentWorst, patternSegments, routeCode, routeName, destShort, originLabel, shareCounts, matchPattern,
  patternStopNames, lookAlikeLabels, segmentRoutes } from "../../../docs/kukan/js/overview.js";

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

test("stop names per pattern follow the route order", () => {
  const ov = { stops: { s1: { name: "A" }, s2: { name: "B" }, s3: { name: "C" } },
    segments: [{ from: "s2", to: "s3", refs: [["a", 1]] }, { from: "s1", to: "s2", refs: [["a", 0], ["b", 0]] }] };
  assert.deepEqual(patternStopNames(ov), { a: ["A", "B", "C"], b: ["A", "B"] });
});

test("look-alike routes get a via stop and their service days", () => {
  const ps = [
    { id: "a", feed: "bus", route_name: "南NT線", headsign: "T2;ハビリセンター（横浜 経由）", trips_per_day: { weekday: 0, saturday: 4, holiday: 4 } },
    { id: "b", feed: "bus", route_name: "南NT線", headsign: "T2;ハビリセンター（横浜・南NT 経由）", trips_per_day: { weekday: 6, saturday: 0, holiday: 0 } },
    { id: "c", feed: "bus", route_name: "別線", headsign: "X1;どこか", trips_per_day: { weekday: 3, saturday: 3, holiday: 3 } },
    { id: "d", feed: "bus", route_name: "桂浜線", headsign: "S3;桂浜", trips_per_day: { weekday: 5, saturday: 5, holiday: 5 } },
    { id: "e", feed: "bus", route_name: "桂浜線", headsign: "S3;桂浜", trips_per_day: { weekday: 2, saturday: 2, holiday: 2 } },
  ];
  const info = { a: { first: "県庁前", last: "ハビリセンター" }, b: { first: "県庁前", last: "ハビリセンター" }, c: { first: "p", last: "q" },
    d: { first: "はりまや橋", last: "桂浜" }, e: { first: "はりまや橋", last: "桂浜" } };
  const names = { a: ["県庁前", "高知競馬場", "ハビリセンター"], b: ["県庁前", "ハビリセンター"], c: ["p", "q"],
    d: ["はりまや橋", "長浜小学校前", "桂浜"], e: ["はりまや橋", "塩谷", "桂浜"] };
  assert.deepEqual(lookAlikeLabels(ps, info, names), {
    a: "高知競馬場 経由・平日の便なし", b: "平日だけ", d: "長浜小学校前 経由", e: "塩谷 経由" });
});

test("look-alike routes with the same stops fall back to weekday trips", () => {
  const ps = [
    { id: "a", feed: "bus", route_name: "線", headsign: "T3;終点", trips_per_day: { weekday: 4, saturday: 1, holiday: 1 } },
    { id: "b", feed: "bus", route_name: "線", headsign: "T3;終点", trips_per_day: { weekday: 2, saturday: 1, holiday: 1 } },
  ];
  const info = { a: { first: "x", last: "y" }, b: { first: "x", last: "y" } };
  assert.deepEqual(lookAlikeLabels(ps, info, { a: ["x", "y"], b: ["x", "y"] }), { a: "平日 4 便", b: "平日 2 便" });
});

test("a segment counts only the routes in the list", () => {
  assert.deepEqual(segmentRoutes([["a", 0], ["x", 3], ["a", 1], ["b", 2]], new Set(["a", "b"])), ["a", "b"]);
  assert.deepEqual(segmentRoutes([["x", 0]], new Set(["a"])), []);
});
