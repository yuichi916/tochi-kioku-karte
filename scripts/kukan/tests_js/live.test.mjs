import { test } from "node:test";
import assert from "node:assert/strict";
import { liveSummary, hhmm } from "../../../docs/kukan/js/live.js";

const at = new Date("2026-12-20T08:05:00+09:00");

test("time is shown in Japan time", () => {
  assert.equal(hhmm(new Date("2026-12-19T23:05:00Z")), "08:05");
});

test("zero vehicles is not reported as safe", () => {
  const s = liveSummary([], { ok: true, at });
  assert.match(s, /いま走っている車両はありません/);
  assert.ok(!/間に合わない区間に 0 台/.test(s));
});

test("fetch failure is explicit", () => {
  assert.match(liveSummary([], { ok: false, at }), /取得できませんでした（08:05）/);
});

test("counts by status", () => {
  const s = liveSummary([{ status: "late" }, { status: "tight" }, { status: "ok" }], { ok: true, at });
  assert.match(s, /3 台/); assert.match(s, /間に合わない区間に 1 台/); assert.match(s, /ぎりぎりの区間に 1 台/);
});

test("no-candidate counts with late, and unknown positions are said", () => {
  const s = liveSummary([{ status: "nocand" }, { status: "late" }, { status: "unknown" }], { ok: true, at });
  assert.match(s, /間に合わない区間に 2 台/); assert.match(s, /区間が分からない車両 1 台/);
});
