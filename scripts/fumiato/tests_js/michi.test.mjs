// 1日分のバスの場所から、便ごと・停留所ごとの遅れを出す所（ふだんの遅れ方の元。scripts/fumiato/michi.cjs）
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import zlib from 'node:zlib'; import { createRequire } from 'node:module';
const req = createRequire(import.meta.url), C = req('../src/core.js'), M = req('../michi.cjs'), D = 'docs/fumiato/data/', J = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const net = J(D + 'net.json'), roads = new Uint8Array(zlib.inflateSync(fs.readFileSync(D + 'roads.bin'))), DAY = '2026-12-21', N = C.day(C.load(net, roads, null), DAY);
const TID = '平日_07時00分_系統208520', I = net.trips.findIndex(t => t[3] == 'b' + TID), t = N.trips[I], P = N.pats[t.pat], S = net.shapes[P.s], n = P.d.length; // 一の谷入口の路線（行きと帰りで同じ道を通る）
const epoch = s => Date.UTC(2026, 11, 21) / 1000 - 9 * 3600 + s;
const at = s => { let a = 0; for (let j = 2; j < S.length; j += 2) { const L = Math.hypot(S[j] - S[j - 2], S[j + 1] - S[j - 1]); if (a + L >= s) { const u = (s - a) / Math.max(L, 1e-9); return [S[j - 2] + (S[j] - S[j - 2]) * u, S[j - 1] + (S[j + 1] - S[j - 1]) * u] } a += L } return S.slice(-2) };
// 時刻表より late 秒おくれて走るバスの、sec の時の場所（停留所では止まる）
const pos = (late, sec) => { const q = sec - late; if (q <= t.sd[0]) return 0; for (let k = 0; k < n - 1; k++) { if (q <= t.sd[k]) return P.d[k]; if (q < t.sa[k + 1]) return P.d[k] + (P.d[k + 1] - P.d[k]) * (q - t.sd[k]) / Math.max(1, t.sa[k + 1] - t.sd[k]) } return P.d[n - 1] };
const bus = (late, sec, seqAt) => { const x = pos(late, sec), [X, Y] = at(x); let k = 0; while (k < n - 1 && P.d[k + 1] <= x) k++; return { trip: TID, seq: P.q[seqAt ? seqAt(k) : k], lat: Y / C.KY + 33.55, lon: X / C.KX + 133.5, ts: epoch(sec) } };
const feeds = (late, f = b => b) => { const out = []; for (let s = t.sd[0] - 180; s <= t.sa[n - 1] + 240; s += 60) out.push({ ts: epoch(s), buses: [f(bus(late, s), s)] }); return out };
const lates = R => new Map(R[TID] || []);

test('時刻表より1分半おくれて走るバスは、どの停留所でも1分半ほどおくれて出る（停留所を40mすぎた時を「出た」とみる）', () => {
  const L = lates(M.passes(N, DAY, feeds(90))); assert.ok(L.size >= n - 2, `${L.size} / ${n}`);
  // 1分ごとの記録のあいだは、同じ速さで走ったとみるので、1つずつは±30秒ほどずれる。始発で止まっていたバスは、いつ動き出したか分からないので、早めに出たとみる（乗りおくれない側）
  for (const [seq, v] of L) assert.ok(v >= (seq == P.q[0] ? 30 : 55) && v <= 135, `${seq} ${v}`);
  const mid = [...L.values()].slice(1); const avg = mid.reduce((a, b) => a + b, 0) / mid.length; assert.ok(avg >= 90 && avg <= 112, `平均では、40m 進む分（10秒ほど）しか大きくならない ${avg}`);
  assert.ok(Math.abs(L.get(P.q[n - 1]) - 90) <= 40, '終点は、着いた時の遅れ');
});

test('時刻表より早く走るバスでも、遅れは0より小さくしない', () => { for (const [, v] of lates(M.passes(N, DAY, feeds(-60)))) assert.ok(v >= 0 && v <= 45, v) });

test('さいごに通った停留所が、帰りの側の同じ名前の停留所に飛んでも、行きの道すじからはずれない', () => {
  const name = k => net.names[P.st[k]], twin = k => P.st.findIndex((_, j) => j > k + 3 && name(j) == name(k));
  let k0 = -1; const R = M.passes(N, DAY, feeds(90, b => { const a = P.q.indexOf(b.seq); if (k0 < 0 && a > 3 && twin(a) > 0) { k0 = a; return { ...b, seq: P.q[twin(a)] } } return b }));
  assert.ok(k0 > 0, '行きと帰りで同じ名前の停留所で、1回飛ばした'); const L = lates(R);
  for (const [seq, v] of L) assert.ok(v >= (seq == P.q[0] ? 30 : 55) && v <= 135, `${seq} ${v}`);
  for (let k = k0 + 1; k < twin(k0); k++) assert.ok(L.has(P.q[k]), `飛んだ先までの停留所 ${k} も残る`);
});

test('ほかの日の便、知らない便、道から遠い場所は使わない', () => {
  const f = q => Object.keys(M.passes(N, DAY, feeds(90, b => ({ ...b, ...q })))).length;
  assert.equal(f({}), 1); assert.equal(f({ trip: TID.replace('平日', '土日祝') }), 0); assert.equal(f({ trip: 'x' }), 0); assert.equal(f({ lat: 33.9 }), 0);
});

test('本物の記録（けさ 7:36 と 7:37 の2つ）からも、遅れが出る', () => {
  const Ima = req('../map/ima.js'), F = ['073646', '073746'].map(s => Ima.read(new Uint8Array(fs.readFileSync(`scripts/fumiato/tests_js/data/ima_20261221_${s}.pb`))));
  const R = M.passes(N, DAY, F); assert.ok(Object.keys(R).length >= 5); for (const q of Object.values(R)) for (const [, v] of q) assert.ok(v >= 0 && v < 5400);
});
