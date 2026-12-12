// GTFS-RT の車両位置（VehiclePosition）を、使う欄だけ読む小さな読み手。外部のライブラリは使わない。
// とさでん交通の車両位置は CC BY 4.0、トークン不要（公開版の API）。

export const RT_URL = "https://api-public.odpt.org/api/v4/gtfs/realtime/odpt_TosadenTraffic_Regularbus_vehicle";

const dec = new TextDecoder();

function reader(bytes, start = 0, end = bytes.length) {
  let pos = start;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const r = {
    more: () => pos < end,
    varint() {
      let result = 0;
      let mul = 1;
      for (let i = 0; i < 10; i++) {
        if (pos >= end) throw new Error("varint が途中で切れています");
        const b = bytes[pos++];
        result += (b & 0x7f) * mul;
        if ((b & 0x80) === 0) return result;
        mul *= 128;
      }
      throw new Error("varint が長すぎます");
    },
    tag() {
      const t = r.varint();
      return [Math.floor(t / 8), t % 8];
    },
    bytesField() {
      const len = r.varint();
      if (pos + len > end) throw new Error("長さが範囲を超えています");
      const s = pos;
      pos += len;
      return [s, s + len];
    },
    float() {
      if (pos + 4 > end) throw new Error("float が途中で切れています");
      const v = view.getFloat32(pos, true);
      pos += 4;
      return v;
    },
    skip(wire) {
      if (wire === 0) r.varint();
      else if (wire === 1) pos += 8;
      else if (wire === 2) r.bytesField();
      else if (wire === 5) pos += 4;
      else throw new Error(`読めない型です（${wire}）`);
      if (pos > end) throw new Error("範囲を超えました");
    },
  };
  return r;
}

function readMessage(bytes, [s, e], handlers) {
  const r = reader(bytes, s, e);
  while (r.more()) {
    const [field, wire] = r.tag();
    const h = handlers[field];
    if (h && h.wire === wire) h.read(r);
    else r.skip(wire);
  }
}

const str = (bytes, [s, e]) => dec.decode(bytes.subarray(s, e));

function readVehicle(bytes, range) {
  const v = { tripId: null, lat: null, lon: null, timestamp: null, vid: null };
  readMessage(bytes, range, {
    1: { wire: 2, read: (r) => readMessage(bytes, r.bytesField(), { 1: { wire: 2, read: (q) => (v.tripId = str(bytes, q.bytesField())) } }) },
    2: { wire: 2, read: (r) => readMessage(bytes, r.bytesField(), {
      1: { wire: 5, read: (q) => (v.lat = q.float()) },
      2: { wire: 5, read: (q) => (v.lon = q.float()) },
    }) },
    5: { wire: 0, read: (r) => (v.timestamp = r.varint()) },
    8: { wire: 2, read: (r) => readMessage(bytes, r.bytesField(), { 1: { wire: 2, read: (q) => (v.vid = str(bytes, q.bytesField())) } }) },
  });
  return v;
}

export function decodeVehiclePositions(bytes) {
  const out = [];
  readMessage(bytes, [0, bytes.length], {
    2: { wire: 2, read: (r) => {
      let id = null;
      let veh = null;
      readMessage(bytes, r.bytesField(), {
        1: { wire: 2, read: (q) => (id = str(bytes, q.bytesField())) },
        4: { wire: 2, read: (q) => (veh = readVehicle(bytes, q.bytesField())) },
      });
      if (veh && veh.lat !== null && veh.lon !== null) {
        out.push({ id: veh.vid || id, tripId: veh.tripId, lat: veh.lat, lon: veh.lon, timestamp: veh.timestamp });
      }
    } },
  });
  return out;
}
