// 計算係（map/work.js）の頼み方ごとの答えを、元の時刻表（GTFS から作った net.json）と合わせる
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import zlib from 'node:zlib'; import vm from 'node:vm'; import { createRequire } from 'node:module';
const C = createRequire(import.meta.url)('../src/core.js'), D = 'docs/fumiato/data/', J = f => JSON.parse(fs.readFileSync(f, 'utf8')), net = J(D + 'net.json'), roads = new Uint8Array(zlib.inflateSync(fs.readFileSync(D + 'roads.bin'))), delays = J(D + 'delays.json');
const box = vm.createContext({ Core: C, postMessage() { }, setTimeout, console }); vm.runInContext(fs.readFileSync('scripts/fumiato/map/work.js', 'utf8') + ';globalThis.tries = tries', box); box.onmessage({ data: { load: { net, roads, delays } } }); const N = C.load(net, roads, delays, true);
const at = n => { const L = net.names.flatMap((s, i) => s == n ? [i] : []); return [0, 1].map(k => L.reduce((a, s) => a + net.stops[s * 2 + k], 0) / L.length) };
const ask = (m, all) => { const out = []; for (const v of box.tries({ id: 1, kind: 1, ...m, o: at(m.o), d: at(m.d) })) { if (v) out.push(v); if (v && v.key == 'end' && !all) break } return out }, pick = L => { const e = L.find(v => v.key == 'end'); return e && { ...e, c: L.find(v => v.key == e.pick) } };
const sec = s => { const [h, m] = s.split(':'); return h * 3600 + m * 60 }, first = c => net.trips[c.rides[0][0]], dayOf = t => t[3].slice(1).split('_')[0];

// 朝・昼・終バスのあと。乗る便は、その日に走る便で、出発より前には出ない
const TIMES = ['6:40', '9:00', '12:30', '17:40'], DAYS = { 平日: '2026-12-22', 土曜: '2026-12-26', 日曜: '2026-12-27', 祝日: '2027-01-11', 年末: '2026-12-31' }, PAIRS = [['一の谷入口', 'JA高知病院'], ['瀬戸', '高知医療センター'], ['朝倉駅前', 'はりまや橋']];
const plain = C.load(net, roads, null), soonest = (o, d, date, t) => { const M = C.day(plain, date), E = C.ends(M, at(o), at(d)); return C.plan(M, t, E.src, E.dstW, { v: 80 / 60 }) }; // 遅れなしの、時刻表だけの答え
for (const [name, date] of Object.entries(DAYS)) test(`出発から：${name}（${date}）。その日の便だけに乗る。着く時刻は時刻表と合う。便が無い時だけ、次の日を出す`, () => {
  let went = 0; for (const [o, d] of PAIRS) for (const t of TIMES) {
    const r = pick(ask({ o, d, date, t0: sec(t) })), p = soonest(o, d, date, sec(t)), what = `${date} ${o} ${t}`; assert.ok(r, what); assert.equal(!p, !!r.over, what + ' その日の便があるか'); if (!p) continue; went++; assert.equal(r.date, date);
    for (const [trip, b, a] of r.c.rides) { const svc = dayOf(net.trips[trip]); assert.ok(name == '平日' ? svc != '土日祝' : svc == '土日祝', what + svc); assert.ok(a > b) }
    const v = N.trips[r.c.rides[0][0]]; assert.ok(r.c.leave >= sec(t) && v.dep[r.c.rides[0][1]] >= r.c.leave, what); const e = r.c.r.people.map(q => q.end ?? 1e9).sort((x, y) => x - y)[50]; assert.ok(e >= p.arr - 300, `${what} 早すぎる`); assert.ok(e <= p.arr + 2700, `${what} ${(e - p.arr) / 60 | 0}分おそい`) // まん中の人でくらべる
  } assert.ok(went >= 9)
});
test('終バスのあとは、次の日の始発。土曜のあとは日曜、金曜のあとは土曜のダイヤ', () => {
  for (const [date, next, svc] of [['2026-12-25', '2026-12-26', '土日祝'], ['2026-12-26', '2026-12-27', '土日祝'], ['2026-12-27', '2026-12-28', '平日'], ['2026-12-31', '2027-01-01', '土日祝'], ['2027-01-03', '2027-01-04', '平日']]) {
    const r = pick(ask({ o: '一の谷入口', d: 'JA高知病院', date, t0: sec('23:30') })); assert.equal(r.over, 1); assert.equal(r.date, next); assert.equal(dayOf(first(r.c)), svc);
    const [trip, b] = r.c.rides[0], s = N.pats[N.trips[trip].pat].st[b], name = net.names[s], early = Math.min(...C.day(N, next).pats.flatMap(p => p.st.flatMap((q, k) => net.names[q] == name && k < p.st.length - 1 ? p.trips.map(i => N.trips[i].dep[k]) : []))); assert.ok(N.trips[trip].dep[b] - early < 3600, `${name} の始発 ${early / 3600} に近い便`)
  }
});
test('夜中の0時すぎは、その日の始発（次の日とは言わない）', () => { const r = pick(ask({ o: '一の谷入口', d: 'JA高知病院', date: '2026-12-22', t0: 600 })); assert.equal(r.over, 0); assert.ok(N.trips[r.c.rides[0][0]].dep[r.c.rides[0][1]] < 8 * 3600) });
test('予約が無ければ、着いた人はおくれた人に数えない', () => { const r = pick(ask({ o: '瀬戸', d: '高知医療センター', date: '2026-12-22', t0: sec('13:00') })); assert.ok(r.c.n < 100); for (const p of r.c.r.people) assert.equal(p.red == null, p.end != null) });
test('予約があって、出発も決めた時は、その出発で間に合うかを数える', () => { const r = pick(ask({ o: '瀬戸', d: '高知医療センター', date: '2026-12-22', t0: sec('13:40'), due: sec('14:15') })); assert.ok(r.c.n > 90) });
test('予約から：ダイヤが変わると、乗る便も変わる', () => { const f = date => pick(ask({ o: '瀬戸', d: '高知医療センター', date, due: sec('14:15') })); assert.equal(dayOf(first(f('2026-12-22').c)), '平日'); const h = f('2026-12-26'); assert.equal(dayOf(first(h.c)), '土日祝'); for (const p of h.c.r.people) if (p.red == null) assert.ok(p.end <= sec('14:15')) });
test('地図の外は、外だと言う', () => { const L = []; for (const v of box.tries({ id: 1, kind: 1, date: '2026-12-22', t0: 36000, o: [50000, 50000], d: at('はりまや橋') })) if (v) L.push(v); assert.equal(JSON.stringify(L), JSON.stringify([{ key: 'none', why: 'out' }])) });
