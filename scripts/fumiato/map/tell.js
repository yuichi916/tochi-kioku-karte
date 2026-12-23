// 計算の結果を、絵と言葉で使う形にする。時刻は0時からの秒、長さは km
const KINDS = ['速い', 'ふつう', 'ゆっくり'], CAR = ['バス', '路面電車'], COL = ['#2d6f8e', '#17784a'], INK = '#14222e', SUN = '#ffc21a', RED = '#d42f1f', BLUE = '#1762b5', FONT = '"Hiragino Sans","Yu Gothic UI",Meiryo,sans-serif';
const hm = t => (t / 3600 | 0) + ':' + String(Math.floor(t / 60) % 60).padStart(2, '0'), long = s => { const m = Math.round(s / 60); return m < 60 ? m + '分' : (m / 60 | 0) + '時間' + (m % 60 ? m % 60 + '分' : '') };
const SAFE = 5; // 間に合わない人が100人のうちこれより多い時は、安心と言わない（work.js と同じ）
const START = ['一の谷入口', 'JA高知病院', '15:00', 1]; // はじめの場面。1本目は細いが深い穴（乗りおくれると1時間おくれる）。2本目は広いが浅い穴（よく乗りおくれるが、それでも間に合う）
const EX = [['一宮神社前', '高知医療センター', '14:30', 1, '1本目の穴がとても深い'], ['瀬戸', '高知医療センター', '14:15', 1, '1分の差で、みぞが広がる'], ['南浦', '高知医療センター', '15:00', 2, 'ゆっくり歩く人。どちらの穴も深い'], ['旭駅前通', '医大病院', '14:00', 1, '路面電車からバスへ。2本目の穴が深い']];
const FAV = { o: ['高知駅前', 'はりまや橋', '朝倉駅前', '一宮神社前', '桂浜', 'イオンモール高知', '旭駅前通', '長浜'], d: ['高知医療センター', '医大病院', 'JA高知病院', '県庁前', '高知駅前', 'はりまや橋', 'イオンモール高知'] };

// ---- 停留所の名前と、ひらがなでのさがし方
let places = [];
const kana = s => s.normalize('NFKC').trim().toLowerCase().replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 96)).replace(/[\s・]/g, '');
function nameAll() {
  const use = new Int32Array(N.nS), m = new Map, B = Core.BOX, Y = N.net.yomi || {}; for (const t of N.trips) for (const s of N.pats[t.pat].st) use[s]++;
  N.net.names.forEach((n, i) => { if (!use[i]) return; const p = stopAt(i), q = m.get(n); if (!q) m.set(n, { n, x: p[0], y: p[1], c: 1, u: use[i] }); else if (Math.hypot(q.x / q.c - p[0], q.y / q.c - p[1]) < 1.2) { q.x += p[0]; q.y += p[1]; q.c++; q.u += use[i] } });
  places = [...m.values()].map(q => ({ n: q.n, p: [q.x / q.c, q.y / q.c], u: q.u, yomi: Y[q.n] || '', y: kana(Y[q.n] || ''), k: kana(q.n) })).filter(({ p: [x, y] }) => x * 1000 > B[0] && x * 1000 < B[2] && y * 1000 > B[1] && y * 1000 < B[3] && Core.snap(N, [x * 1000, y * 1000])).sort((a, b) => b.u - a.u)
}
const placeOf = n => places.find(q => q.n == n);
function search(s, end) {
  const k = kana(s); if (!k) return FAV[end].map(placeOf).filter(Boolean); const rank = q => q.k == k || q.y == k ? 0 : q.k.startsWith(k) || q.y.startsWith(k) ? 1 : q.k.includes(k) || q.y.includes(k) ? 2 : 9;
  return places.map(q => [rank(q), q]).filter(q => q[0] < 9).sort((a, b) => a[0] - b[0] || b[1].u - a[1].u).slice(0, 30).map(q => q[1])
}
const nearest = p => { let b = null, m = 1e9; for (const q of places) { const d = Math.hypot(q.p[0] - p[0], q.p[1] - p[1]); if (d < m) { m = d; b = q } } return [b, m] }, nearName = p => { const [b, m] = nearest(p); return b.n + (m > .12 ? 'の近く' : '') };

const lineName = r => N.net.routes[r].replace(/^(bus|tram)|_.*$|[上下]り/g, '').replace(/^(.*)下$|^(.*)上$/, '$1$2');

// ---- 結果：1つの出発時刻ぶん。s は「ぜんぶ乗れた時」、miss は「i 本目に乗りおくれた時」の100人
const mid = a => a.length ? a.sort((x, y) => x - y)[a.length >> 1] : null, lost = p => p.seg.some(q => q[0] == 2);
const clk = (s, trip, day) => { const k = trip * 64 + day; return s.clk.get(k) || s.clk.set(k, Core.times(s.N, trip, day, s.hold ? [s.hold] : null)).get(k) };
function crowdOf(r, hold) { const s = Object.defineProperty({ hold, t0: r.t0, me: r.o.map(v => v / 1000), go: r.d.map(v => v / 1000), walks: r.paths.map(line), clk: new Map, people: r.people.map(p => ({ day: p.day, seg: p.seg, end: p.end ?? Infinity, red: p.red })) }, 'N', { value: N }); /* N：この答えを計算した時の時刻と遅れ */ s.legs = legsOf(s); return s }
const up = t => Math.ceil(t / 60) * 60; // 着く時刻は、分を切り上げて見せる（14:30 の予約に 14:30:40 に着く時、「14:30着 ×」と出さないため）
const middle = L => [...L].sort((a, b) => a.end - b.end)[L.length >> 1];
// 今走っているバスなら、その停留所に何分おくれて来そうか（まん中の人）。今の場所が分からない時は null
const lateNow = (t, b) => N.rt && N.rt.has(t) ? Math.max(0, Math.round(mid(Array.from({ length: N.days }, (_, d) => Core.times(N, t, d).dep[b] - N.base.trips[t].sd[b])) / 60)) : null, sayNow = q => q ? `今、約${q}分遅れ` : '今、時刻どおり';
const rideOf = ([t, b, a]) => { const v = N.base.trips[t], P = N.pats[v.pat], n = N.net.names; return { trip: t, k: b, at: v.dep[b], now: lateNow(t, b), stop: P.st[b], from: n[P.st[b]], to: n[P.st[a]], kind: v.kind, short: v.kind ? '電車' : 'バス', line: v.kind ? '' : lineName(P.r), end: n[P.st[P.st.length - 1]] } };
function courseOf(m) {
  const s = crowdOf(m.r), ok = s.people.filter(p => !lost(p)); if (ok.length > 4) s.legs = legsOf({ ...s, people: ok }); /* 地図には、目ざした道だけを出す */ const you = middle(ok.length ? ok : s.people), c = { key: m.key, leave: m.leave, n: m.n, s, you, arr: up(you.end), rides: m.rides.map((q, i) => ({ ...rideOf(q), spare: m.spare[i] })) };
  c.miss = m.miss.map(x => { // steps：次に乗るもの、foot：さいごに歩く分
    const s = crowdOf(x.r, x.hold), p = middle(s.people), j = p.seg.findIndex(q => q[0] == 2 && q[4] == x.trip && q[5] == x.k), G = p.seg.slice(j + 1), z = G[G.length - 1]; s.main = c.s;
    return { ...x, r: null, s, you: p, missed: p.seg[j][1], end: p.end < 1e8 ? up(p.end) : null, steps: p.end < 1e8 ? G.filter(q => q[0] == 3).map(q => ({ ...rideOf(q.slice(3, 6)), t: [q[1], q[2]] })) : [], foot: z && z[0] == 0 ? Math.round((z[2] - z[1]) / 60) : 0 }
  }); return c
}
// みぞのはば＝乗りつぎの難しさ。100人のうち、おそいほうから10番目の人の残り時間で決める。10分より長ければ、またげる細さ。early：早めに出る分（1本目だけに効く）
const spares = (c, i, early) => c.rides[i].spare.map(v => v + (i ? 0 : early));
function wideOf(c, i, early) { const L = spares(c, i, early); if (!L.length) return .7; const q = L[L.length * .1 | 0] / 60; return q >= 0 ? .3 + 1.6 * Math.exp(-q / 4) : 1.9 + .9 * L.filter(v => v < 0).length / L.length }
const fallOf = (c, i, early) => spares(c, i, early).filter(v => v < 0).length;
// 1本目まで、5分のよゆうを持てる出発。おすすめに使う
const earlyOf = c => c.rides.length ? Math.max(0, Math.ceil((300 - c.rides[0].spare[c.rides[0].spare.length * .1 | 0]) / 60 - .05)) * 60 : 0;

// その日の便が、いまどこにいるか
function placeOn(s, trip, day, t) {
  const P = N.pats[N.trips[trip].pat], { arr, dep } = clk(s, trip, day), n = arr.length; let k = P.d[0]; if (t >= arr[n - 1]) k = P.d[n - 1]; else if (t > dep[0]) { let a = 0, b = n - 1; while (b - a > 1) { const m = a + b >> 1; arr[m] <= t ? a = m : b = m } k = t <= dep[a] ? P.d[a] : mix(P.d[a], P.d[b], Math.min(1, (t - dep[a]) / Math.max(1, arr[b] - dep[a]))) } return along(shapeOf(P.s), k / 1000)
}
// 使った道：同じ区間をまとめる
function cut(L, a, b) { const A = [along(L, a).slice(0, 2)]; for (let i = 0; i < L.d.length; i++) if (L.d[i] > a && L.d[i] < b) A.push(L.p[i]); A.push(along(L, b).slice(0, 2)); return A }
function legsOf(s) {
  const m = new Map; for (const p of s.people) for (const q of p.seg) {
    if (q[0] == 0) { const k = 'w' + q[3], e = m.get(k) || m.set(k, { car: -1, pts: s.walks[q[3]].p, n: 0 }).get(k); e.n++ }
    if (q[0] == 3) { const t = N.trips[q[3]], P = N.pats[t.pat], k = P.s + '_' + q[4] + '_' + q[5], e = m.get(k) || m.set(k, { car: t.kind, pts: cut(shapeOf(P.s), P.d[q[4]] / 1000, P.d[q[5]] / 1000), n: 0 }).get(k); e.n++ }
  } return [...m.values()].sort((a, b) => a.n - b.n)
}

// ---- 文字で読む：絵と同じことを、言葉にする（読みあげにも使う）
const nth = m => m.of < 2 ? '' : `${m.i + 1}本目に`;
function nextStep(c, m) {
  const L = m.steps, n = L.length, here = N.net.names[m.stop], car = r => `${hm(r.at)}の${r.short}${r.line ? `「${r.line}」` : ''}`; if (m.end == null) return 'その日は、もう次の乗りものがない。'; if (!n) return '歩いて行く。';
  return (L[0].from != here ? `${L[0].from}まで歩いて、` : '') + `${car(L[0])}に乗る。` + L.slice(1).map((r, i) => (L[i].to == r.from ? `${r.from}で、` : `${L[i].to}でおりて、${r.from}へ歩き、`) + `${car(r)}に乗りかえ。`).join('') + (m.foot > 1 ? `${L[n - 1].to}でおりて、${m.foot}分歩く。` : '')
}
const diff = (e, due, best) => { const d = Math.floor(e / 60) - Math.floor((due ?? best) / 60); if (due == null) return d > 0 ? `うまくいった時より${long(d * 60)}おそい` : ''; return d > 0 ? `予約に${long(d * 60)}おくれる` : '予約に間に合う' };
const WEEK = '日月火水木金土', dayName = d => `${+d.slice(5, 7)}月${+d.slice(8)}日（${WEEK[Core.week(d)]}）`, table = () => N.holi ? '土日祝ダイヤ' : '平日ダイヤ';
function wordsOf(c, tau, due, on, dn, date) {
  const early = c.leave - tau, R = c.rides, say = e => { const s = diff(e, due, c.arr); return s && s + '。' }; let h = `<p>${dayName(date)}、${table()}。</p><p><b>${hm(tau)}</b>に、${on}を出る。${dn}に着くのは<b>${hm(c.arr)}</b>ごろ。${say(c.arr)}</p>`;
  if (!R.length) return h + '<p>歩いて着ける近さ。</p>'; h += '<ol>' + R.map((r, i) => { const f = fallOf(c, i, early), s = spares(c, i, early), q = s.length ? Math.floor(s[s.length * .1 | 0] / 60) : 0; return `<li><b>${hm(r.at)}</b> ${r.from}から、${CAR[r.kind]}${r.line ? `「${r.line}」` : ''}（${r.end} 行き）。${r.now == null ? '' : `<b>${sayNow(r.now)}。</b>`}<br>${f ? `100人のうち${f}人が、ここで乗りおくれる。` : `おそい人でも、${q ? q + '分' : '1分より短い時間'}のこして着く。`}</li>` }).join('') + '</ol>';
  return h + c.miss.map(m => `<p><b>${nth(m)}乗りおくれたら</b><br>${nextStep(c, m)}${m.end ? `<b>${hm(m.end)}</b>ごろ着く。${say(m.end)}` : ''}${m.other && m.end && m.other - m.end > 240 ? `同じ路線の次を待つと、着くのは${hm(m.other)}。` : ''}</p>`).join('')
}
