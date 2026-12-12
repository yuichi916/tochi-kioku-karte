import { test } from "node:test";
import assert from "node:assert/strict";
import { normKana, searchStops, sameNameIds, loreText } from "../../../docs/kukan/js/mae.js";

const STOPS = {
  "2001_01": { name: "はりまや橋", lon: 133.5424, lat: 33.5607, at: [] },
  "2001_02": { name: "はりまや橋", lon: 133.5426, lat: 33.5605, at: [] },
  "9_01": { name: "ハリマヤ橋北", lon: 133.5430, lat: 33.5620, at: [] },
  "5_01": { name: "桟橋通五丁目", lon: 133.5390, lat: 33.5450, at: [] },
  "7_01": { name: "はりまや橋", lon: 133.9000, lat: 33.9000, at: [] },
};

test("kana and width differences are ignored", () => {
  assert.equal(normKana("ハリマヤ　橋"), normKana("はりまや橋"));
  assert.equal(normKana("ＪＲ"), normKana("jr"));
});

test("search groups close poles of the same name and ranks prefix matches first", () => {
  const r = searchStops(STOPS, "ハリマヤ");
  // 同じ名前でも離れた所にある停留所は別の行にする
  assert.deepEqual(r.map((x) => x.name), ["はりまや橋", "はりまや橋", "ハリマヤ橋北"]);
  assert.deepEqual(r[0].ids.sort(), ["2001_01", "2001_02"]);
  assert.deepEqual(searchStops(STOPS, ""), []);
  assert.deepEqual(searchStops(STOPS, "桟橋").map((x) => x.name), ["桟橋通五丁目"]);
});

test("same-name poles are merged only when they are close", () => {
  assert.deepEqual(sameNameIds(STOPS, "2001_01").sort(), ["2001_01", "2001_02"]);
});

test("monument text drops markup", () => {
  assert.equal(loreText("昭和南海地震<br>(1946年12月21日)"), "昭和南海地震 (1946年12月21日)");
});
