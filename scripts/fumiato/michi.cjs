// 1日分のバスの場所（GTFS-RT の車両位置）から、便ごと・停留所ごとの遅れを出す。ふだんの遅れ方（delays.json）の元にする（delays.py が呼ぶ）
// 遅れの決め方は「今から出る」（Core.spots）と、当たり具合の試し（shiken/hyouka.cjs）と同じ：今の時刻 −（バスの場所での時刻表の時刻）。
// 届く「遅れの数字」は使わない。12/21 の記録では、場所から測るより始発で約43秒、とちゅうで約13秒おそく出ていた。
// 使い方：node scripts/fumiato/michi.cjs 日付(2026-12-21) pbのフォルダ  →  {便: [[停留所の番号, 遅れ(秒)], …]} を書き出す
const C = require('./src/core.js');

const GO = 40, NEAR = 60, BACK = 100, FAST = 20, GAP = 300; // 停留所を40mすぎた時を「出た」とみる。道から60mより遠い場所、後ろへ100mより戻る並び、秒速20mより速い並び、5分より長くあいた間は使わない
// 道すじ S の上で、lo〜hi の間の、(x, y) に一番近い所（はじからの道のり）。60mより遠ければ null
function onLine(S, [x, y], lo, hi) {
  let a = 0, best = null, m = NEAR;
  for (let j = 2; j < S.length && a < hi + 1; j += 2) {
    const vx = S[j] - S[j - 2], vy = S[j + 1] - S[j - 1], L = Math.hypot(vx, vy);
    if (L && a + L > lo - 1) { const u = Math.min(1, Math.max(0, Math.max((lo - a) / L, Math.min((hi - a) / L, ((x - S[j - 2]) * vx + (y - S[j - 1]) * vy) / L / L)))), q = Math.hypot(S[j - 2] + vx * u - x, S[j - 1] + vy * u - y); if (q < m) { m = q; best = a + L * u } }
    a += L;
  } return best;
}

// feeds：Ima.read の答えの並び。返すのは {便の名前: [[停留所の番号(seq), 遅れ(秒、0より小さくしない)], …]}
function passes(N, date, feeds) {
  const net = N.base.net, id = new Map(net.trips.map((t, i) => [t[3].slice(1), i])), obs = new Map;
  for (const F of feeds) for (const b of F.buses) {
    const i = id.get(b.trip), now = C.jst(b.ts * 1000); if (i == null || !N.on[i] || N.trips[i].kind || now.date != date || !isFinite(b.lat + b.lon)) continue;
    const P = N.pats[N.trips[i].pat], d = P.d, n = d.length, a = P.q.indexOf(b.seq); if (a < 0) continue;
    const c = []; // 届いた停留所の側と、同じ名前の停留所の側（行きと帰りで同じ道を通る路線では、帰りの側に飛ぶことがある）
    for (let j = 0; j < n; j++) { if (j != a && net.names[P.st[j]] != net.names[P.st[a]]) continue; const x = onLine(net.shapes[P.s], C.xy(b.lon, b.lat), d[Math.max(0, j - 1)], d[Math.min(n - 1, j + 3)]); if (x != null && !c.includes(x)) c.push(x) }
    if (c.length) { if (!obs.has(i)) obs.set(i, []); obs.get(i).push({ sec: now.sec, c }) }
  }
  const out = {};
  for (const [i, L] of obs) {
    L.sort((a, b) => a.sec - b.sec);
    // 道すじ：後ろへもどらず、速すぎない並びで、いちばん多くの記録を通るもの
    const pts = L.flatMap((o, j) => o.c.map(x => ({ j, sec: o.sec, x }))), best = pts.map(() => 1), from = pts.map(() => -1);
    for (let q = 0; q < pts.length; q++) for (let r = 0; r < q; r++) { const a = pts[r], b = pts[q]; if (a.j < b.j && b.x >= a.x - BACK && b.x <= a.x + BACK + (b.sec - a.sec) * FAST && best[r] + 1 > best[q]) { best[q] = best[r] + 1; from[q] = r } }
    const X = []; for (let q = best.indexOf(Math.max(...best)); q >= 0; q = from[q]) X.unshift(pts[q]);
    const pass = Q => { for (let j = 1; j < X.length; j++) { const a = X[j - 1], b = X[j]; if (a.x <= Q + 1 && b.x >= Q && b.sec - a.sec <= GAP && b.x > a.x) return a.sec + (Q - a.x) / (b.x - a.x) * (b.sec - a.sec) } return null };
    const t = N.trips[i], P = N.pats[t.pat], n = P.d.length, q = [];
    for (let k = 0; k < n; k++) { const last = k == n - 1, s = pass(last ? P.d[k] : P.d[k] + GO); if (s != null) q.push([P.q[k], Math.max(0, Math.round(s - (last ? t.sa[k] : t.sd[k])))]) } // 終点は着いた時
    if (q.length) out[net.trips[i][3].slice(1)] = q;
  }
  return out;
}

module.exports = { passes, onLine };

if (require.main === module) {
  const fs = require('fs'), zlib = require('zlib'), Ima = require('./map/ima.js'), [date, dir] = process.argv.slice(2), D = 'docs/fumiato/data/';
  const net = JSON.parse(fs.readFileSync(D + 'net.json', 'utf8')), roads = new Uint8Array(zlib.inflateSync(fs.readFileSync(D + 'roads.bin'))), N = C.day(C.load(net, roads, null), date);
  const feeds = []; for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.pb')).sort()) { try { feeds.push(Ima.read(new Uint8Array(fs.readFileSync(dir + '/' + f)))) } catch { } } // こわれた記録は飛ばす
  process.stdout.write(JSON.stringify(passes(N, date, feeds)));
}
