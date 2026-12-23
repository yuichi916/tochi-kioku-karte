// 計算係。頼み方は2つ。どちらも、m.date のダイヤで計算する。m.rt（今のバスの場所。Core.spots）と m.now（今の時刻）があれば、今の遅れも使う（答えに live がつく）
//   予約から（t0 なし）：安心な出発（100人のうち95人が間に合う、一番おそい出発）をさがして送り、そのあと、前後の出発を足していく
//   出発から（t0 あり）：その時刻に家を出て、ちゃんと乗れる一番早い便をさがして送り、そのあと、前後の便を足していく。due は無くてもよい。もう便が無ければ、次に走る日の始発を送る（over：何日あとか）
let base, latest = 0; const red = r => r.people.filter(p => p.red != null).length;
const STEP = 5, BACK = 120, SAFE = 5, WIDE = 90, MORE = 3; // 早くするのは2時間前まで。つまみで動かせるのは、安心な出発の90分前から、間に合わない便2本まで
function maker(N, m) { // t0 に出た時の行き方を作る係。前と同じ便なら null、行き方が無ければ 0
  const pack = r => ({ o: r.o, d: r.d, t0: r.t0, kind: r.kind, people: r.people, paths: r.paths }), due = m.due ?? Infinity, same = { o: m.o, d: m.d, kind: m.kind, jit: 0, n: 100 }, seen = new Set;
  return t0 => {
    const r = Core.judge(Core.crowd(N, { ...same, t0 }), due), w = Core.course(N, r); if (!w) return 0; const key = w.rides.length ? 'c' + w.rides[0][0] : 'walk'; if (seen.has(key)) return null; seen.add(key);
    const leave = w.rides.length ? Core.leave(N, w.legs, m.kind) : m.t0 != null ? t0 : Math.floor((due - Math.max(...r.people.filter(p => p.seg.length == 1).map(p => p.end - t0))) / 60) * 60, /* 歩くだけの時は、おそい人でも間に合う時刻 */ c = Core.judge(Core.crowd(N, { ...same, t0: leave, plans: [{ legs: w.legs }], keep: Array(100).fill(0) }), due);
    const miss = w.rides.slice(0, 4).map((_, i) => { const x = Core.missed(N, { o: m.o, d: m.d, t0: leave, kind: m.kind, due, legs: w.legs, i }), b = x.opts[0], z = !b.wait && x.opts.find(o => o.wait); return { i, of: w.rides.length, trip: x.trip, k: x.k, stop: x.stop, slack: x.slack, hold: x.holds && x.holds[0], wait: b.wait, other: z && z.mid < 1e8 ? z.mid : null, r: pack(b.r) } });
    return { key, from: Math.min(t0, leave), leave, rides: w.rides, spare: Core.spare(c, w.rides), n: red(c), r: pack(c), miss }
  }
}
function* more(at, from, back, ahead) { // 前の便と、あとの便
  for (let t = back[0], k = 0; k < back[1] && t >= Math.max(0, back[2]); t -= STEP * 60) { const e = at(t); if (e) { yield e; t = Math.min(t, e.leave); k++ } else yield null }
  for (let t = from + 60, k = 0; k < ahead && t < from + WIDE * 60; t += STEP * 60) { const e = at(t); if (e) { yield e; t = Math.max(t, e.leave + 60 - STEP * 60); k++ } else yield null }
}
function* byDue(N, m) {
  const q = Core.latest(N, m), at = maker(N, m); if (!q) return yield { key: 'none', why: 'day' };
  const now = at(q.t0); if (!now) return yield { key: 'none', why: 'day' }; yield now; let best = now, last = now.leave;
  if (!q.soon) for (let t = now.leave - STEP * 60; best.n > SAFE && t >= Math.max(4 * 3600, now.leave - BACK * 60); t -= STEP * 60) { const e = at(t); if (e) { yield e; last = e.leave; if (e.n < best.n) best = e } else yield null }
  yield { key: 'end', pick: best.key, soon: !!q.soon }; if (now.rides.length) yield* more(at, now.leave, [Math.min(last, best.leave) - STEP * 60, MORE, best.leave - WIDE * 60], 2)
}
function* byGo(N, m) {
  let at = maker(N, m), date = m.date, over = 0, e = null; for (let t = m.t0; t < m.t0 + 3600; t = Math.max(t + 60, e ? e.leave + 60 : 0)) { e = at(t); if (e === 0 || e && (e.leave >= m.t0 || !e.rides.length)) break; yield null } // 出たすぐあとの便は、おそい人が乗れないので、次の便にする
  while (!e && over < 10) { date = Core.later(m.date, ++over); N = Core.day(base, date); at = maker(N, m); e = at(4 * 3600); yield null } // きょうの便が終わっていたら、次に走る日の始発
  if (!e) return yield { key: 'none', why: 'day' }; const live = !!m.rt && !over, put = v => v && { ...v, date, live }; yield put(e); yield put({ key: 'end', pick: e.key, over });
  if (e.rides.length) for (const v of more(at, e.leave, [(over ? e.leave : m.t0) - STEP * 60, over ? 0 : 2, Math.max(m.t0 - 45 * 60, m.rt ? m.now : 0)], MORE)) yield put(v)
}
function* tries(m) { let N = Core.day(base, m.date); if (m.rt) N = Core.now(N, m.rt, m.now); const E = Core.ends(N, m.o, m.d); if (!E) yield { key: 'none', why: 'out' }; else { yield* (m.t0 == null ? byDue : byGo)(N, m); yield { key: 'all' } } }
onmessage = ({ data: m }) => {
  if (m.load) { base = Core.load(m.load.net, m.load.roads, m.load.delays); postMessage({ ready: 1 }); return }
  latest = m.id; const q = tries(m); (function step() { if (m.id != latest) return; const v = q.next(); if (v.value) postMessage({ date: m.date, ...v.value, id: m.id }); if (!v.done) setTimeout(step) })() // 新しいたのみが来たら、古いほうはやめる
};
