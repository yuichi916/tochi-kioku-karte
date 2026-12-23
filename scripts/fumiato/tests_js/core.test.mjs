import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import zlib from 'node:zlib'; import { createRequire } from 'node:module';
const C = createRequire(import.meta.url)('../src/core.js'), D = 'docs/fumiato/data/', J = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const net = J(D + 'net.json'), roads = new Uint8Array(zlib.inflateSync(fs.readFileSync(D + 'roads.bin')));
const N = C.load(net, roads, J('scripts/fumiato/tests_js/delays_fixture.json')), NONE = C.load(net, roads, null), T0 = 16.3 * 3600;
const P = { 朝倉: C.xy(133.4868, 33.5458), 桂浜: C.xy(133.5733, 33.4985), 駅: C.xy(133.5437, 33.5672), 医療: C.xy(133.5859, 33.5316), 旭: C.xy(133.5085, 33.5625) };
const go = (a, b, kind = 1, x = {}) => C.crowd(N, { o: P[a] || a, d: P[b] || b, t0: T0, kind, ...x });

test('時刻表どおりの一番早い行き方が、別の書き方で作った答えと同じ', () => {
  const R = N.roads, bad = [];
  for (const q of J('scripts/fumiato/tests_js/answers.json')) {
    const near = n => C.stopsNear(N, C.walkFrom(N, n, 1200), 1200), r = C.plan(N, q.t0, near(q.o), C.perStop(N, near(q.d)), { v: 80 / 60 });
    if (q.arr == null ? r != null : !r || Math.abs(r.arr - q.arr) > 2) bad.push([q, r && r.arr]);
  }
  assert.deepEqual(bad, []);
});
test('歩く道のりが、別の書き方で作った答えと同じ', () => { for (const q of J('scripts/fumiato/tests_js/answers.json').slice(0, 12)) assert.ok(Math.abs(C.walkFrom(N, q.o, 1e9).dist[q.d] - q.walk) < 1) });
test('行き方をたどると、時刻がもどらず、場所もつながる', () => {
  for (const k of [0, 1, 2]) for (const p of go('朝倉', '桂浜', k).people) for (let i = 1; i < p.seg.length; i++) { assert.ok(p.seg[i][1] >= p.seg[i - 1][2] - .01, JSON.stringify(p.seg)); assert.ok(p.seg[i][2] >= p.seg[i][1]) }
});
test('同じ入力なら、同じ結果', () => assert.deepEqual(go('朝倉', '桂浜').people, go('朝倉', '桂浜').people));
test('400人いる。着いた人は終わりの時刻を持ち、赤い人は乗りそこねた時刻を持つ', () => {
  const r = go('朝倉', '桂浜'); assert.equal(r.people.length, 400);
  for (const p of r.people) { assert.ok(p.end == null || p.end > T0); if (p.red != null) assert.ok(p.seg.some(s => s[0] == 2 && s[1] == p.red)) }
});
test('乗りそこねたら、次に乗るまで15分以上待つ人だけが赤い', () => {
  for (const p of go('朝倉', '桂浜', 2).people) { const i = p.seg.findIndex(s => s[0] == 2); if (i < 0) { assert.equal(p.red, null); continue } if (p.red != null) { const r = p.seg.findIndex(s => s[0] == 2 && s[1] == p.red), n = p.seg.slice(r).find(s => s[0] == 3); assert.ok(!n || n[1] - p.red >= 900) } }
});
test('ゆっくり歩く人は、走れる人より遅く着く（まん中の人で）', () => { const m = k => go('朝倉', '桂浜', k).people.map(p => p.end ?? 1e9).sort((a, b) => a - b)[200]; assert.ok(m(2) >= m(0)) });
test('太い道は「たよれる道」：選ばれた数が一番多い行き方は、遅い方から2割目が一番早い組に近い', () => {
  const r = go('朝倉', '桂浜'), n = r.plans.map((_, i) => r.people.filter(p => p.plan == i).length), top = n.indexOf(Math.max(...n)), best = Math.min(...r.plans.map(p => p.q80));
  assert.ok(r.plans[top].q80 - best < 600, JSON.stringify(r.plans.map((p, i) => [n[i], p.q80 - best])));
});

// 見落としやすい所
test('1 海の上・山の中は、近くの道に寄せる。遠すぎれば断る', () => { assert.equal(C.snap(N, C.xy(133.60, 33.474)), null); const s = C.snap(N, [P.駅[0] + 20, P.駅[1] + 20]); assert.ok(s && s.dist < 120) });
test('2 すぐ近くなら歩いて着く', () => { const r = go('駅', [P.駅[0] + 250, P.駅[1] - 150]); assert.ok(r.people.every(p => p.end != null)); assert.ok(r.people.filter(p => !p.seg.some(s => s[0] == 3)).length > 380) });
test('3 その日のうちに着けなくても固まらず、赤い人として残る', () => { const r = C.crowd(N, { o: P.朝倉, d: P.桂浜, t0: 22.5 * 3600, kind: 2 }); assert.equal(r.people.length, 400); assert.ok(r.people.every(p => p.end == null && p.red != null)) });
test('4 待たせると、乗れる人が増える。関係のない人と、待たせる前の動きは変わらない', () => {
  const a = go('桂浜', '朝倉', 2), m = C.worst(a); assert.ok(m && m.n > 10, '乗りそこねた人が少なすぎて試験にならない');
  const b = go('桂浜', '朝倉', 2, { holds: [{ trip: m.trip, k: m.k, sec: 600 }], keep: a.people.map(p => p.plan), plans: a.plans });
  const miss = r => r.people.filter(p => p.seg.some(s => s[0] == 2 && s[4] == m.trip && s[5] == m.k)).length;
  assert.ok(miss(b) < miss(a)); let same = 0;
  const full = r => r.people.map(p => ({ ...p, seg: p.seg.map(s => s[0] ? s : [0, s[1], s[2], r.paths[s[3]]]) })), A = full(a), B = full(b); // 道の番号でなく、道の線そのもので比べる
  A.forEach((p, i) => { const q = B[i], touch = s => (s[0] == 3 || s[0] == 2) && s[s[0] == 3 ? 3 : 4] == m.trip; const j = p.seg.findIndex(touch), e = q.seg.findIndex(touch); if (j < 0 && e < 0) { assert.deepEqual(q, p); same++ } else assert.deepEqual(q.seg.slice(0, Math.max(0, Math.min(j, e) - 2)), p.seg.slice(0, Math.max(0, Math.min(j, e) - 2))) }); assert.ok(same > 50);
});
test('4b 待たせたバスに乗っている人は、その分おくれる（悪い面も出る）', () => {
  const a = go('桂浜', '朝倉', 1), c = {}; for (const p of a.people) for (const s of p.seg) if (s[0] == 3 && p.red == null) c[s[3]] = (c[s[3]] || 0) + 1; const trip = +Object.keys(c).sort((x, y) => c[y] - c[x])[0];
  const b = go('桂浜', '朝倉', 1, { holds: [{ trip, k: 0, sec: 600 }], keep: a.people.map(p => p.plan), plans: a.plans }); assert.ok(a.people.some((p, i) => p.end != null && (b.people[i].end ?? 1e9) > p.end + 300));
});
test('5 遅れの記録が1件もなくても動く。路面電車は時刻表どおり', () => { const r = C.crowd(NONE, { o: P.朝倉, d: P.桂浜, t0: T0, kind: 1 }); assert.equal(r.people.length, 400); const i = net.trips.findIndex(t => net.pats[t[0]].k == 1); assert.ok(C.late(N, i, 0).every(v => v == 0)) });
test('どの便も、時刻表より早くは出ない。時刻はもどらない', () => { for (let i = 0; i < N.trips.length; i += 3) { const { arr, dep } = C.times(N, i, 0), t = N.trips[i]; for (let k = 0; k < dep.length; k++) { assert.ok(dep[k] >= t.dep[k]); assert.ok(dep[k] >= arr[k]); if (k) assert.ok(arr[k] >= dep[k - 1]) } } });
test('高知市のどこからどこへでも、こわれずに計算できる（40組）。3人ぶんで3秒まで', () => {
  let s = 3; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647, B = C.BOX; let n = 0, slow = 0;
  while (n < 40) { const p = () => [B[0] + (B[2] - B[0]) * rnd(), B[1] + (B[3] - B[1]) * rnd()], o = p(), d = p(); if (!C.snap(N, o) || !C.snap(N, d)) continue; n++; const once = () => { const t = performance.now(); for (const kind of [0, 1, 2]) { const r = C.crowd(N, { o, d, t0: T0, kind }); assert.equal(r.people.length, 400) } return performance.now() - t }, t = once(); slow = Math.max(slow, t < 3000 ? t : Math.min(t, once(), once())) } // 機械が混んでいただけの時に落ちないよう、おそかった組は測りなおす
  console.log('一番かかった組', Math.round(slow), 'ms'); assert.ok(slow < 3000);
});
// 同じ便に乗るなら、わざわざ遠い停留所まで歩かない。乗りかえも、よゆうが一番長い所でする
const gain = (p, v) => { // その行き方に、もっとよい乗る所・乗りかえる所が残っていれば、何秒ぶんよくなるか
  let worst = 0; const L = p.legs.filter(l => l.trip != null), w = (a, b) => a == b ? 0 : (N.foot[a].find(q => q[0] == b) || [0, 1e9])[1] / v, st = l => N.pats[N.trips[l.trip].pat].st;
  for (let i = 1; i < L.length; i++) { const A = L[i - 1], B = L[i], f = (a, k) => N.trips[B.trip].dep[k] - N.trips[A.trip].arr[a] - 1.5 * w(st(A)[a], st(B)[k]), now = f(A.a, B.b); for (let a = A.b + 1; a < st(A).length; a++) for (let k = 0; k < B.a; k++) worst = Math.max(worst, f(a, k) - now) } return worst };
test('はりまや橋から種崎へ行く人は、はりまや橋のあたりで乗る', () => { const i = n => N.net.names.indexOf(n), at = n => [N.S[i(n) * 2], N.S[i(n) * 2 + 1]], r = C.crowd(N, { o: at('はりまや橋'), d: at('種崎四区'), t0: 15.33 * 3600, kind: 1, jit: 0, n: 20 });
  for (const p of r.people) { const w = p.seg[0][0] ? 0 : p.seg[0][2] - p.seg[0][1]; assert.ok(w < 5 * 60, `${Math.round(w / 60)}分も歩いた`) } });
test('同じ2つの便を使うなら、よゆうが一番長い所で乗りかえる', () => { for (const q of J('scripts/fumiato/tests_js/answers.json').slice(0, 40)) { const w = C.walkFrom(N, q.o, 1e9), x = C.walkFrom(N, q.d, 1e9), p = C.plan(N, 15 * 3600, C.stopsNear(N, w, 1500), C.perStop(N, C.stopsNear(N, x, 1500)), { v: 1.3 }); if (p) assert.ok(gain(p, 1.3) < 1, `あと${gain(p, 1.3) | 0}秒よくできる`) } });
test('記録が1日だけでも、遅れは1人ずつちがう。自分の便の記録は、そのまま使う', () => { const i = 0, pat = net.trips[0][0], D = { days: ['d'], profs: [0, 60, 120, 180, 240, 300, 360].map(s => [0, s, 1000, s]), own: { [i]: [6] }, line: { [pat]: [0, 1, 2, 3, 4, 5] }, hour: {} }, M = C.load(net, roads, D, true), end = d => C.late(M, i, d).at(-1);
  assert.ok(M.days >= 8); assert.equal(end(0), 360); const rest = Array.from({ length: M.days - 1 }, (_, d) => end(d + 1)); assert.ok(new Set(rest).size > 3); assert.ok(!rest.includes(360)) });
test('記録が8日より多ければ、本物の日だけを使う', () => { const D = { profs: [], own: {}, line: {}, hour: {} }, nine = { ...D, days: Array.from({ length: 9 }, (_, i) => 'd' + i) }; assert.equal(C.load(net, roads, nine, true).days, 9) });

// 予約の時刻から逆に考える
const V = k => (C.KIND[k][0] - 2 * C.KIND[k][1]) / 60, arrBy = (a, b, t0, k) => { const w = C.walkFrom(N, C.snap(N, P[a]).node, 3000), x = C.walkFrom(N, C.snap(N, P[b]).node, 3000), near = w => { const L = C.stopsNear(N, w, 3000), m = Math.min(...L.map(q => q[1])); return L.filter(q => q[1] <= Math.max(1200, m + 300)) }; const p = C.plan(N, t0, near(w), C.perStop(N, near(x)), { v: V(k) }); return p ? p.arr : Infinity };
test('ぎりぎりの出発：時刻表どおりなら間に合い、1分おそいと間に合わない', () => { for (const [a, b, h] of [['朝倉', '医療', 10], ['桂浜', '駅', 9.5], ['旭', '医療', 14]]) for (const kind of [0, 1, 2]) {
  const due = h * 3600, q = C.latest(N, { o: P[a], d: P[b], due, kind }); assert.ok(q && !q.soon); assert.equal(q.t0 % 60, 0); assert.ok(q.arr <= due); assert.equal(q.arr, arrBy(a, b, q.t0, kind)); assert.ok(arrBy(a, b, q.t0 + 60, kind) > due, `${a}→${b} ${h}時 ${kind}`) } });
test('すぐ近くなら、歩く時間だけ前に出る', () => { const due = 10 * 3600, q = C.latest(N, { o: P.駅, d: [P.駅[0] + 250, P.駅[1] - 150], due, kind: 1 }); assert.ok(due - q.t0 < 15 * 60 && q.arr <= due && q.arr > due - 120, JSON.stringify(q)) });
test('その時刻までに着けない時は、一番早く着ける時刻を返す', () => { const due = 5 * 3600, q = C.latest(N, { o: P.朝倉, d: P.桂浜, due, kind: 1 }); assert.ok(q.soon && q.arr > due && q.t0 < q.arr); assert.equal(q.arr, arrBy('朝倉', '桂浜', 4 * 3600, 1)); assert.equal(q.arr, arrBy('朝倉', '桂浜', q.t0, 1)) });
test('海の上からは、答えを出さない', () => assert.equal(C.latest(N, { o: C.xy(133.60, 33.474), d: P.駅, due: 36000, kind: 1 }), null));
test('間に合わない人：予約の時刻をすぎて着く人と、着けない人だけを赤くする', () => {
  const raw = go('桂浜', '朝倉', 2), due = raw.people.map(p => p.end ?? 1e9).sort((a, b) => a - b)[280], r = C.judge(raw, due); // 7割の人が着いた時刻を、予約の時刻にする
  let late = 0, fine = 0, miss = 0; for (const p of r.people) { if (p.end != null && p.end <= due) { assert.equal(p.red, null); if (p.seg.some(s => s[0] == 2)) fine++; continue } late++; assert.ok(p.red != null);
    const M = p.seg.filter(s => s[0] == 2); if (!M.length) assert.equal(p.red, due); else { miss++; assert.ok(M.some(s => s[1] == p.red)) } } assert.ok(late > 10 && late < 390 && miss > 5, JSON.stringify([late, fine, miss])); });
test('何度も乗りそこねた人は、一番長く待つことになった所で赤くなる', () => { const ride = (a, b, i) => [3, a, b, i, 0, 1], p = { end: 9000, red: null, seg: [[2, 100, 100, 5, 1, 0, 9], [1, 100, 400, 5], ride(400, 900, 2), [2, 900, 900, 6, 3, 0, 9], [1, 900, 4500, 6], ride(4500, 9000, 4)] }; assert.equal(C.judge({ people: [p] }, 8000).people[0].red, 900); assert.equal(C.judge({ people: [{ ...p }] }, 9000).people[0].red, null) });

// ---- もし、乗りおくれたら
const spot = n => { let x = 0, y = 0, c = 0; net.names.forEach((m, i) => { if (m == n && N.node[i] >= 0) { x += N.S[i * 2]; y += N.S[i * 2 + 1]; c++ } }); return [x / c, y / c] };
const IF = { o: spot('一宮神社前'), d: spot('高知医療センター'), t0: 12 * 3600 + 59 * 60, kind: 1, due: 14.5 * 3600 }, base = (M = N) => C.judge(C.crowd(M, { ...IF, jit: 0, n: 100 }), IF.due);
test('一番多い行き方：間に合った人が実際に乗った便と同じで、行き方の中身もそろっている', () => {
  const r = base(), m = C.main(N, r), sig = p => p.seg.filter(s => s[0] == 3).map(s => s.slice(3, 6).join('_')).join('/'), c = {}; for (const p of r.people) if (p.red == null) c[sig(p)] = (c[sig(p)] || 0) + 1;
  assert.equal(c[m.rides.map(x => x.join('_')).join('/')], Math.max(...Object.values(c))); assert.deepEqual(m.legs.filter(l => l.trip != null).map(l => [l.trip, l.b, l.a]), m.rides); assert.ok(m.rides.length >= 2)
});
for (const i of [0, 1]) test(`${i + 1}本目に乗りおくれたら：100人とも、そのバスが出たすぐあとに来て、次の手で動く`, () => {
  const m = C.main(N, base()), q = C.missed(N, { ...IF, legs: m.legs, i }), [trip, k] = m.rides[i]; assert.deepEqual([q.trip, q.k], [trip, k]); assert.ok(q.opts.length >= 1 && q.opts.length <= 3);
  for (const o of q.opts) { assert.equal(o.r.people.length, 100); for (const p of o.r.people) {
    const z = p.seg.findIndex(s => s[0] == 2 && s[4] == trip && s[5] == k); assert.ok(z >= 0, '乗りおくれていない人がいる'); const s = p.seg[z], go = s[1] - s[6], real = C.times(N, trip, p.day, null).dep[k]; assert.ok(Math.abs(go - real) < .01 && s[6] >= 30 && s[6] <= 240, JSON.stringify(s));
    assert.ok(!p.seg.some(s => s[0] == 3 && s[3] == trip && s[4] == k)); for (let j = 1; j < p.seg.length; j++) assert.ok(p.seg[j][1] >= p.seg[j - 1][2] - .01); assert.equal(p.red == null, p.end != null && p.end <= IF.due) } }
  const late = o => o.r.people.map(p => p.end ?? 1e9).sort((a, b) => a - b)[89]; for (const o of q.opts.slice(1)) assert.ok(late(q.opts[0]) <= late(o) + 120, 'おすすめの次の手が、ほかよりおそい')
});
test('2本目に乗りおくれたら：同じ路線の次を待つより、別のバスで動くほうが早い場面で、両方を出す', () => {
  const q = C.missed(N, { ...IF, legs: C.main(N, base()).legs, i: 1 }), mid = o => o.r.people.map(p => p.end ?? 1e9).sort((a, b) => a - b)[50], w = q.opts.find(o => o.wait); assert.ok(!q.opts[0].wait && w); assert.ok(mid(w) - mid(q.opts[0]) > 900, [mid(w), mid(q.opts[0])].join());
  assert.equal(N.pats[N.trips[w.legs.find(l => l.trip != null).trip].pat].r, N.pats[N.trips[q.trip].pat].r) // 待つ＝同じ路線
});
test('何分の遅れまでなら乗りつげるか：その分までは全員乗れて、こえると乗りおくれる人が出る（遅れの記録がないとき）', () => {
  const r = base(NONE), m = C.main(NONE, r), q = C.missed(NONE, { ...IF, legs: m.legs, i: 1 }), [t, b] = m.rides[0], lost = sec => C.crowd(NONE, { ...IF, jit: 0, n: 100, plans: [{ legs: m.legs }], keep: Array(100).fill(0), holds: [{ trip: t, k: b, sec }] }).people.filter(p => p.seg.some(s => s[0] == 2)).length;
  assert.ok(q.slack > 60, q.slack); assert.equal(lost(q.slack - 30), 0); assert.ok(lost(q.slack + 120) > 50); assert.equal(C.missed(NONE, { ...IF, legs: m.legs, i: 0 }).slack, null) // 1本目は、前の乗りものがない
});
test('最終のバスに乗りおくれたら：着けない、と出す', () => {
  const last = C.latest(N, { ...IF, due: 30 * 3600 }), r = C.judge(C.crowd(N, { ...IF, t0: last.t0, jit: 0, n: 100 }), 30 * 3600), m = C.main(N, r), q = C.missed(N, { ...IF, t0: last.t0, due: 30 * 3600, legs: m.legs, i: 0 }); assert.equal(q.opts.length, 1); assert.ok(q.opts[0].r.people.every(p => p.end == null && p.red != null))
});

// ---- 断面の絵に使う数：乗りつぎの残り時間と、出る時刻ごとの行き方
const due1 = 14.5 * 3600, start1 = { o: P.朝倉, d: P.医療, due: due1, kind: 1 };
const fixed = (t0, legs) => C.judge(C.crowd(N, { ...start1, t0, jit: 0, n: 100, plans: [{ legs }], keep: Array(100).fill(0) }), due1);
test('乗りつぎの残り時間：乗れた人は0以上、乗りおくれた人は0より小さい。人数も、実際に乗った人と合う', () => {
  const q = C.latest(N, start1); for (const v of [0, 30, 60]) {
    const t0 = q.t0 - v * 60, r = C.judge(C.crowd(N, { ...start1, t0, jit: 0, n: 100 }), due1), w = C.course(N, r), c = fixed(t0, w.legs), G = C.spare(c, w.rides); assert.equal(G.length, w.rides.length);
    G.forEach((L, i) => { const [trip, k] = w.rides[i], on = c.people.filter(p => p.seg.some(s => s[0] == 3 && s[3] == trip && s[4] == k)).length, off = c.people.filter(p => p.seg.some(s => s[0] == 2 && s[4] == trip && s[5] == k)).length; assert.equal(L.filter(x => x >= 0).length, on); assert.equal(L.filter(x => x < 0).length, off); for (let j = 1; j < L.length; j++) assert.ok(L[j] >= L[j - 1]) })
  }
});
test('1人も間に合わない出発でも、目ざした行き方を答える', () => { const q = C.latest(N, start1), r = C.judge(C.crowd(N, { ...start1, t0: q.t0 + 40 * 60, jit: 0, n: 100 }), due1); assert.ok(r.people.every(p => p.red != null)); assert.equal(C.main(N, r), null); const w = C.course(N, r); assert.ok(w && w.legs) });
test('その便に乗れる、一番おそい出発：ぎりぎりなら全員乗れて、5分おそいと乗りおくれる人が出る', () => {
  const q = C.latest(N, start1), w = C.course(N, C.judge(C.crowd(N, { ...start1, t0: q.t0, jit: 0, n: 100 }), due1)), t = C.leave(N, w.legs, 1); assert.equal(t % 60, 0); assert.ok(t >= q.t0);
  assert.ok(C.spare(fixed(t, w.legs), w.rides)[0][5] >= 0); assert.ok(C.spare(fixed(t + 300 + 60 * Math.ceil(w.legs[0].start / 70), w.legs), w.rides)[0][5] < 0)
});

// ---- 日付でダイヤをえらぶ
const DAY = { 平日: '2026-12-25', 学校のある平日: '2026-12-21', 土: '2026-12-26', 日: '2026-12-27', 年末: '2026-12-30', 元日: '2027-01-01', 成人の日: '2027-01-11' }, kinds = M => [...new Set(M.net.trips.filter((_, i) => M.on[i]).map(t => t[3].split('_')[0]))].sort().join();
test('日付で、走るダイヤが決まる。祝日と年末年始は土日祝、学校のある平日は朝の電車がふえる', () => {
  for (const [k, w] of [['平日', 'b平日,t平日'], ['学校のある平日', 'b平日,t●,t平日'], ['土', 'b土日祝,t土日祝'], ['日', 'b土日祝,t土日祝'], ['年末', 'b土日祝,t土日祝'], ['元日', 'b土日祝,t土日祝'], ['成人の日', 'b土日祝,t土日祝']]) { const M = C.day(N, DAY[k]); assert.equal(kinds(M), w, k); assert.equal(M.holi, w.includes('土日祝')) }
  assert.equal(kinds(N), 'b平日,t平日'); // 日付を言わなければ、ふつうの平日
});
test('時刻表の期間より先の日も、曜日でえらんで動く', () => { for (const [d, w] of [['2027-05-03', 'b土日祝,t土日祝'], ['2027-05-06', 'b平日,t平日'], ['2028-06-03', 'b土日祝,t土日祝'], ['2028-06-05', 'b平日,t平日']]) assert.equal(kinds(C.day(N, d)), w, d) });
test('その日に走らない便には、だれも乗らない', () => {
  for (const d of Object.values(DAY)) { const M = C.day(N, d); for (const t0 of [7.2, 12, 19]) for (const p of C.crowd(M, { o: P.桂浜, d: P.医療, t0: t0 * 3600, kind: 1, n: 60 }).people) for (const s of p.seg) if (s[0] == 3) assert.ok(M.on[s[3]], d) }
});
test('ダイヤを切りかえても、平日の答えは変わらない', () => { const a = go('朝倉', '桂浜').people; C.crowd(C.day(N, DAY.日), { o: P.朝倉, d: P.桂浜, t0: T0, kind: 1 }); assert.deepEqual(go('朝倉', '桂浜').people, a) });
test('日付のたし算は、月と年をまたぐ', () => { assert.equal(C.later('2026-12-30', 3), '2027-01-02'); assert.equal(C.later('2028-02-28', 1), '2028-02-29') });
test('日本時間は、見る人の時計の国によらない', () => { assert.deepEqual(C.jst(Date.UTC(2026, 11, 20, 15, 0, 30)), { date: '2026-12-21', sec: 30 }); assert.deepEqual(C.jst(Date.UTC(2026, 11, 20, 14, 59, 0)), { date: '2026-12-20', sec: 86340 }) });
test('「何日の記録で計算」は、えらんだ日のダイヤの記録の日を言う（平日は平日の記録、土日祝と元日は休みの日の記録）', () => {
  const F = J('scripts/fumiato/tests_js/delays_fixture.json'), M = C.load(net, roads, { ...F, days: ['2026-12-21'], h: { ...F, days: ['2026-12-20'] } });
  assert.equal(C.recorded(C.day(M, '2026-12-22')), '12月21日');
  assert.equal(C.recorded(C.day(M, '2026-12-27')), '12月20日');
  assert.equal(C.recorded(C.day(M, '2027-01-01')), '12月20日');
  assert.equal(C.recorded(C.day(C.load(net, roads, { ...F, days: ['2026-12-21', '2026-12-22'] }), '2026-12-22')), '12月21日・12月22日');
  assert.equal(C.recorded(C.day(C.load(net, roads, { ...F, days: ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25'] }), '2026-12-22')), '12月21日から12月25日までの5日');
  assert.equal(C.recorded(C.day(NONE, '2026-12-22')), '');
});
test('1本目に乗りおくれたら：出発地から歩いて行ける停留所（1200m まで）も、次の手にさがす（一の谷入口 13:14 をのがしたら、みづき坂中央 14:10 のバスのほうが早い）', () => {
  const M = C.day(N, '2026-12-22'), q0 = { o: spot('一の谷入口'), d: spot('JA高知病院'), kind: 1, due: 15 * 3600 }, t0 = C.latest(M, q0).t0, r = C.judge(C.crowd(M, { ...q0, t0, jit: 0, n: 100 }), q0.due), m = C.main(M, r);
  assert.equal(M.base.net.names[M.pats[M.trips[m.rides[0][0]].pat].st[m.rides[0][1]]], '一の谷入口');
  const q = C.missed(M, { ...q0, t0, legs: m.legs, i: 0 }), first = o => o.legs != 'walk' && o.legs.find(l => l.trip != null), at = o => { const l = first(o); return l && M.base.net.names[M.pats[M.trips[l.trip].pat].st[l.b]] }, late = o => o.r.people.map(p => p.end ?? 1e9).sort((a, b) => a - b)[89];
  assert.equal(at(q.opts[0]), 'みづき坂中央', q.opts.map(at).join());
  const w = q.opts.find(o => o.wait); if (w) assert.ok(late(q.opts[0]) < late(w) - 1800, '同じ路線の次を待つより、30分より早い');
});
