import { test } from "node:test";
import assert from "node:assert/strict";
import { decodeVehiclePositions, RT_URL } from "../../../docs/kukan/js/rt.js";
import { nearestSegment } from "../../../docs/kukan/js/geo.js";

// ---- テスト用の小さな protobuf の書き手 ----
const enc = new TextEncoder();
function varint(n) {
  const out = [];
  let v = BigInt(n);
  do {
    let b = Number(v & 0x7fn);
    v >>= 7n;
    if (v > 0n) b |= 0x80;
    out.push(b);
  } while (v > 0n);
  return out;
}
const tag = (field, wire) => varint((field << 3) | wire);
const lenField = (field, bytes) => [...tag(field, 2), ...varint(bytes.length), ...bytes];
const strField = (field, s) => lenField(field, [...enc.encode(s)]);
const varField = (field, n) => [...tag(field, 0), ...varint(n)];
function floatField(field, x) {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setFloat32(0, x, true);
  return [...tag(field, 5), ...b];
}
function vehicle({ tripId, lat, lon, ts, vid }) {
  return [
    ...lenField(1, strField(1, tripId)),
    ...lenField(2, [...floatField(1, lat), ...floatField(2, lon)]),
    ...varField(5, ts),
    ...lenField(8, strField(1, vid)),
  ];
}
const entity = (id, veh) => [...strField(1, id), ...lenField(4, veh)];
function withUnknownFields(ent) {
  const fixed64 = [...tag(9, 1), 1, 2, 3, 4, 5, 6, 7, 8];
  return [...varField(7, 300), ...strField(8, "知らない欄"), ...fixed64, ...ent];
}
const header = () => lenField(1, [...strField(1, "2.0"), ...varField(3, 1797000000)]);
const feed = (entities) => new Uint8Array([...header(), ...entities.flatMap((e) => lenField(2, e))]);

test("decode one vehicle", () => {
  const bytes = feed([entity("v1", vehicle({ tripId: "T100", lat: 33.5597, lon: 133.5311, ts: 1797000000, vid: "bus-12" }))]);
  const [v] = decodeVehiclePositions(bytes);
  assert.equal(v.tripId, "T100"); assert.equal(v.id, "bus-12");
  assert.ok(Math.abs(v.lat - 33.5597) < 1e-5 && Math.abs(v.lon - 133.5311) < 1e-5);
  assert.equal(v.timestamp, 1797000000);
});

test("unknown fields are skipped", () => {
  const bytes = feed([withUnknownFields(entity("v1", vehicle({ tripId: "T1", lat: 33.5, lon: 133.5, ts: 1, vid: "x" })))]);
  assert.equal(decodeVehiclePositions(bytes).length, 1);
});

test("entity without a position is left out", () => {
  const bytes = feed([[...strField(1, "alert-only")]]);
  assert.deepEqual(decodeVehiclePositions(bytes), []);
});

test("nearest segment within 100 m", () => {
  const segs = [{ line: [[133.530, 33.560], [133.531, 33.560]] }, { line: [[133.531, 33.560], [133.532, 33.560]] }];
  assert.equal(nearestSegment(segs, 133.5315, 33.5601), 1);
  assert.equal(nearestSegment(segs, 133.60, 33.60), null);
});

test("rt url has no token", () => {
  assert.ok(RT_URL.startsWith("https://api-public.odpt.org/") && !RT_URL.includes("consumerKey"));
});
