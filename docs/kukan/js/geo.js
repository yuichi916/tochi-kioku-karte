// 小さな範囲の距離を、緯度で縮めた平面の近似で測る（市内なら誤差は 1% 未満）。

const M_PER_DEG_LAT = 110574;

function toXY(lon, lat, lat0) {
  return [lon * 111320 * Math.cos((lat0 * Math.PI) / 180), lat * M_PER_DEG_LAT];
}

function distToSegment(p, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

export function distanceToLine(line, lon, lat) {
  const p = toXY(lon, lat, lat);
  let best = Infinity;
  for (let k = 0; k < line.length; k++) {
    const a = toXY(line[k][0], line[k][1], lat);
    const b = k + 1 < line.length ? toXY(line[k + 1][0], line[k + 1][1], lat) : a;
    best = Math.min(best, distToSegment(p, a, b));
  }
  return best;
}

export function nearestSegment(segments, lon, lat, maxM = 100) {
  let best = null;
  let bestD = maxM;
  segments.forEach((seg, i) => {
    const d = distanceToLine(seg.line || [], lon, lat);
    if (d <= bestD) {
      bestD = d;
      best = i;
    }
  });
  return best;
}
