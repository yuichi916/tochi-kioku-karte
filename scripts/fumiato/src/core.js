// 「踏みあと」の計算。画面を持たない：Worker と画面の両方で使い、Node で試験する。
// 長さは m、時刻は0時からの秒。400人は、同じ「わたし」の400通りの未来。
const Core = (() => {
  const KX = 111320 * Math.cos(33.55 * Math.PI / 180), KY = 110950, xy = (lon, lat) => [(lon - 133.5) * KX, (lat - 33.55) * KY];
  const BOX = [-1480, -8560, 13780, 7150];             // 道のデータがある範囲
  const PEOPLE = 400, SCOUT = 40;                       // 人の数、先に歩かせる人の数
  const APP = 80 / 60, FOOT = 450, NEAR = 1200, FAR = 3000, RED = 900, NEVER = 4 * 3600, GONE = 40; // GONE：「乗りおくれたら」で、バスが出て何秒あとに来たことにするか
  const KIND = [[107, 9], [80, 8], [45, 6]];           // 歩く速さ（分速 m：まん中、ばらつき）。厚生労働省「生活活動のメッツ表」2026年1月版の かなり速歩＝107、歩行（ほどほど）＝75〜85、非常に遅い＝53未満 から

  // ---- 乱数：種を「人・日・便」で決める。バスを待たせても、関係のない人は変わらない
  const hash = (...v) => { let h = 2166136261; for (const x of v) { h = Math.imul(h ^ x, 16777619); h ^= h >>> 13 } return h >>> 0 };
  function rng(...v) { let a = hash(...v); return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 } }
  const gauss = r => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(6.283185307 * r());

  // ---- データを開く
  function openRoads(b) {
    const u = new Uint32Array(b.buffer, b.byteOffset, 4), [n, s, e, m] = u; let at = b.byteOffset + 16; const take = (T, c) => { const v = new T(b.buffer, at, c); at += c * 2; return v };
    const X = take(Int16Array, n), Y = take(Int16Array, n), stop = take(Uint16Array, s), A = take(Uint16Array, e), B = take(Uint16Array, e), L = take(Uint16Array, e), K = take(Uint16Array, e), M = take(Int16Array, m * 2);
    const head = new Uint32Array(n + 1), mid = new Uint32Array(e + 1); for (let i = 0; i < e; i++) { head[A[i] + 1]++; head[B[i] + 1]++; mid[i + 1] = mid[i] + K[i] } for (let i = 0; i < n; i++) head[i + 1] += head[i];
    const put = head.slice(), adj = new Uint32Array(e * 2); for (let i = 0; i < e; i++) { adj[put[A[i]]++] = i; adj[put[B[i]]++] = i }
    const cell = new Map; for (let i = 0; i < n; i++) { const k = Math.floor(X[i] / 200) * 1000 + Math.floor(Y[i] / 200); (cell.get(k) || cell.set(k, []).get(k)).push(i) }
    return { n, X, Y, stop, A, B, L, M, mid, head, adj, cell };
  }
  function load(net, roadBytes, delays, light) { // light：歩いての乗りかえを作らない（画面の側は計算しないため）
    if (roadBytes.byteOffset % 4) roadBytes = roadBytes.slice();
    const nS = net.stops.length / 2, roads = openRoads(roadBytes), node = Int32Array.from(roads.stop, v => v == 65535 ? -1 : v);
    const trips = net.trips.map(([pat, t0, prof]) => { const q = net.profs[prof], n = q.length / 2, p = net.pats[pat], arr = new Int32Array(n), dep = new Int32Array(n); for (let i = 0; i < n; i++) { arr[i] = t0 + q[i * 2]; dep[i] = t0 + q[i * 2 + 1] } return { pat, kind: p.k, arr, dep, ...spread(arr, dep, p.d) } });
    const pats = net.pats.map(p => ({ ...p, trips: [] })); trips.forEach((t, i) => pats[t.pat].trips.push(i)); for (const p of pats) p.trips.sort((a, b) => trips[a].dep[0] - trips[b].dep[0]);
    const at = Array.from({ length: nS }, () => []); pats.forEach((p, i) => p.st.forEach((s, k) => { if (k < p.st.length - 1) at[s].push(i, k) }));
    const atNode = new Map; node.forEach((v, s) => { if (v >= 0) (atNode.get(v) || atNode.set(v, []).get(v)).push(s) });
    const N = { net, roads, node, atNode, trips, pats, at, nS, S: net.stops, nR: net.routes.length, delays, memo: new Map }; N.base = N; if (light) return day(N);
    N.foot = Array.from({ length: nS }, (_, s) => node[s] >= 0 ? stopsNear(N, walkFrom(N, node[s], FOOT), FOOT).filter(q => q[0] != s) : []);
    for (let a = 0; a < nS; a++) if (node[a] < 0) for (let b = 0; b < nS; b++) if (a != b) { const d = 1.3 * Math.hypot(N.S[a * 2] - N.S[b * 2], N.S[a * 2 + 1] - N.S[b * 2 + 1]); if (d < 330 * 1.3) { N.foot[a].push([b, d]); if (node[b] >= 0) N.foot[b].push([a, d]) } }
    return day(N);
  }
  // ---- 日付（YYYY-MM-DD）でダイヤをえらぶ。言わなければ、ふつうの平日。時刻表の期間の外なら、曜日（と、ほかの会社線の祝日）でえらぶ
  const later = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10), week = d => new Date(d + 'T00:00:00Z').getUTCDay(), jst = now => { const s = new Date(now + 324e5).toISOString(); return { date: s.slice(0, 10), sec: +s.slice(11, 13) * 3600 + +s.slice(14, 16) * 60 + +s.slice(17, 19) } };
  function running(cal, date) {
    if (!date) return cal.map(c => c.n == '平日'); const d = date.replace(/-/g, ''), w = (week(date) + 6) % 7, inside = f => cal.some(c => c.f == f && c.a && c.a <= d && d <= c.z), run = c => c.add.includes(d) || c.w[w] == '1' && !c.del.includes(d);
    const on = cal.map(c => inside(c.f) && run(c)), names = new Set(cal.filter((_, i) => on[i]).map(c => c.n)); return cal.map((c, i) => inside(c.f) ? on[i] : names.size ? c.n != '●' && names.has(c.n) : c.w[w] == '1')
  }
  // その日の N。便の番号はどの日も同じ。遅れは、平日と土日祝で別の記録を使う（土日祝の記録がなければ同じもの）
  function day(N, date) {
    N = N.base; const cal = N.net.cal || [], svc = N.net.svc || '', R = running(cal, date), key = R.map(Number).join(''); let M = N.memo.get(key); if (M) return M;
    const on = Uint8Array.from(N.trips, (_, i) => cal.length ? R[+svc[i]] : 1), pats = N.pats.map(p => ({ ...p, trips: p.trips.filter(i => on[i]) })), at = N.at.map(L => { const o = []; for (let i = 0; i < L.length; i += 2) if (pats[L[i]].trips.length) o.push(L[i], L[i + 1]); return o });
    const holi = cal.some((c, i) => R[i] && c.n == '土日祝'), delays = N.delays && holi && N.delays.h || N.delays, real = delays ? delays.days.length : 0; M = { ...N, on, pats, at, holi, delays, real, days: tries(real), lateMemo: new Map }; N.memo.set(key, M); return M
  }
  // その日の遅れの記録の日の言い方（「12月21日」「12月21日・12月22日」「12月21日から12月25日までの5日」）。記録が無ければ ''
  function recorded(M) {
    const D = M.delays ? M.delays.days : [], say = d => `${+d.slice(5, 7)}月${+d.slice(8, 10)}日`;
    return D.length < 4 ? D.map(say).join('・') : `${say(D[0])}から${say(D[D.length - 1])}までの${D.length}日`;
  }
  // 時刻表は分単位。同じ分に並ぶ停留所は、距離で時刻を分ける（時刻表より早くはしない）
  function spread(arr, dep, d) {
    const A = Float64Array.from(arr), B = Float64Array.from(dep), n = A.length;
    for (let i = 0; i < n - 1;) {
      let j = i; while (j + 1 < n && arr[j + 1] <= dep[i]) j++;
      if (j > i) { const e = j + 1 < n ? j + 1 : j, t0 = dep[i], t1 = e > j ? Math.min(arr[e], t0 + 60) : t0 + 60, L = Math.max(1, d[e] - d[i]); for (let q = i + 1; q <= j; q++) A[q] = B[q] = t0 + (t1 - t0) * (d[q] - d[i]) / L }
      i = j + 1;
    }
    return { sa: A, sd: B };
  }

  // ---- 歩く道
  function walkFrom(N, from, max) {
    const { n, A, B, L, head, adj } = N.roads, dist = new Float64Array(n).fill(Infinity), via = new Int32Array(n).fill(-1), hd = [0], hn = [from]; dist[from] = 0;
    const push = (d, v) => { let i = hd.length; hd.push(d); hn.push(v); while (i) { const p = i - 1 >> 1; if (hd[p] <= d) break; hd[i] = hd[p]; hn[i] = hn[p]; i = p } hd[i] = d; hn[i] = v };
    while (hd.length) {
      const d = hd[0], u = hn[0], ld = hd.pop(), ln = hn.pop(); if (hd.length) { let i = 0; for (; ;) { let c = 2 * i + 1; if (c >= hd.length) break; if (c + 1 < hd.length && hd[c + 1] < hd[c]) c++; if (hd[c] >= ld) break; hd[i] = hd[c]; hn[i] = hn[c]; i = c } hd[i] = ld; hn[i] = ln }
      if (d > dist[u]) continue; for (let i = head[u]; i < head[u + 1]; i++) { const e = adj[i], w = A[e] == u ? B[e] : A[e], q = d + L[e] / 5; if (q < dist[w] && q <= max) { dist[w] = q; via[w] = e; push(q, w) } }
    }
    return { from, dist, via };
  }
  const stopsNear = (N, w, r) => { const o = []; for (const [v, S] of N.atNode) if (w.dist[v] <= r) for (const s of S) o.push([s, w.dist[v]]); return o };
  const perStop = (N, L) => { const o = new Float64Array(N.nS).fill(Infinity); for (const [s, d] of L) o[s] = d; return o };
  function snap(N, [x, y]) { // 一番近い道の点。350m より遠ければ null
    const { X, Y, cell } = N.roads, cx = Math.floor(x / 200), cy = Math.floor(y / 200); let best = null, bd = 350; for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) for (const v of cell.get((cx + i) * 1000 + cy + j) || []) { const d = Math.hypot(X[v] - x, Y[v] - y); if (d < bd) { bd = d; best = v } }
    return best == null ? null : { node: best, dist: bd, x: X[best], y: Y[best] };
  }
  function trace(N, w, to) { // 歩いた道の線（始まりから to まで、[x,y,x,y,…]）
    const { X, Y, A, B, M, mid } = N.roads, o = []; let v = to; while (v != w.from && w.via[v] >= 0) { const e = w.via[v], fwd = B[e] == v, q = []; for (let i = mid[e]; i < mid[e + 1]; i++) q.push([M[i * 2], M[i * 2 + 1]]); if (fwd) q.reverse(); o.push([X[v], Y[v]], ...q); v = fwd ? A[e] : B[e] }
    o.push([X[v], Y[v]]); return o.reverse().flat();
  }

  // ---- 遅れ。自分の便の記録 → 同じ系統の記録（少なければ、同じ時間帯の記録もまぜる） → なければ0
  // 記録が8日より少ないあいだは、日を水ましする。水ましの日の遅れは、ほかの便の記録からえらぶ。そうしないと、全員に同じ遅れがあたり、結果が0人か100人のどちらかになる
  const tries = n => n && n < 8 ? n * Math.ceil(16 / n) : Math.max(1, n);
  function late(N, i, day) {
    const key = i * 64 + day; let o = N.lateMemo.get(key); if (o) return o; const t = N.base.trips[i], n = t.arr.length; o = new Float64Array(n); N.lateMemo.set(key, o); const D = N.delays; if (!D || t.kind) return o;
    let p = D.own[i] && day < N.real ? D.own[i][day] : -1; if (p == null || p < 0) { const h = Math.floor(t.dep[0] / 3600); let L = D.line[t.pat] || []; for (let q = 0; L.length < 5 && q < 20; q++) for (const e of q ? [h - q, h + q] : [h]) if (D.hour[e]) L = L.concat(D.hour[e]); if (!L.length) return N.rt && N.rt.has(i) ? pinned(N, t, N.rt.get(i), o) : o; p = L[hash(i, day, 5) % L.length] }
    const q = D.profs[p], m = q.length / 2; for (let k = 0; k < n; k++) { const f = 1000 * k / (n - 1); let j = 0; while (j < m - 1 && q[j * 2 + 2] < f) j++; const a = q[j * 2], b = q[j * 2 + 2]; o[k] = Math.max(0, f <= a || j == m - 1 ? q[j * 2 + 1] : q[j * 2 + 1] + (q[j * 2 + 3] - q[j * 2 + 1]) * (f - a) / Math.max(1, b - a)) }
    return N.rt && N.rt.has(i) ? pinned(N, t, N.rt.get(i), o) : o;
  }
  // ---- 今のバス。届いた場所（map/ima.js）から、便ごとの今の遅れを出す：その場所を、時刻表では何時に通るはずか、とくらべる
  // → [{ i：便, x：はじめからの道のり m, k：次の停留所が何番目か（0 は、始発の停留所で待っている）, late, sec：その場所にいた時刻 }]
  const OFF = 60, HOLD = [1800, 3600]; // OFF：道からこれより離れた場所（m）は使わない。HOLD：30分先までは今の遅れをそのまま効かせ、60分先までに、ふだんの遅れ方へもどす（12/20 の記録で決めた）
  // 行きと帰りで同じ道を通る路線では、届く「さいごに通った停留所」が、ときどき反対の側に飛ぶ（12/21 の朝。そのままだと「5分早い」「27分おくれ」に見える）。そこで、同じ名前の停留所の側にもあてはめて、
  // 3分より早く走っているように見える側は捨て、mem（Map。前に読んだ場所。読んだ分をここに足す）があれば、そこから続く側を使う（続く側が無ければ、そのバスは使わない）。
  // 前に読んだ場所が無い時は、届いた停留所の側を信じる（12/20 の記録では、そのほうが当たった。帰りの側に飛んでいて、そのうえ早く見えない時は、まちがえる）
  const EARLY = 180, BACK = 300, FAST = 20; // BACK・FAST：前に読んだ場所から、BACK m より後ろへもどった側と、秒速 FAST m より速く進み、そのうえ遅れが4分よりかわった側は使わない（場所だけ止まっていて、あとで追いつく時がある）
  function spots(N, buses, date, mem) {
    N.byId ||= N.base.byId ||= new Map(N.net.trips.map((t, i) => [t[3].slice(1), i])); const out = [], nm = N.net.names;
    for (const b of buses) {
      const i = N.byId.get(b.trip), now = jst(b.ts * 1000); if (i == null || !N.on[i] || N.base.trips[i].kind || now.date != date || !isFinite(b.lat + b.lon)) continue;
      const t = N.base.trips[i], P = N.pats[t.pat], d = P.d, n = d.length, at = P.q.indexOf(b.seq); if (at < 0) continue; const p = xy(b.lon, b.lat), C = [];
      for (let j = at, m = 0; m <= n; j = m++) { if (m && (j == at || nm[P.st[j]] != nm[P.st[at]])) continue; const x = onLine(N.net.shapes[P.s], p, d[Math.max(0, j - 1)], d[Math.min(n - 1, j + 3)]); if (x == null) continue;
        let k = 0; if (x > 40) { k = 1; while (k < n && d[k] < x) k++; if (d[n - 1] - x < 40) k = n } const a = Math.max(0, Math.min(k, n - 1) - 1), u = Math.min(1, Math.max(0, (x - d[a]) / Math.max(1, d[a + 1] - d[a]))), late = now.sec - (k ? t.sd[a] + (t.sa[a + 1] - t.sd[a]) * u : t.sd[0]);
        if (late >= -EARLY) C.push({ i, x, k, late, sec: now.sec, at: !m }) }
      const w = mem && mem.get(i), dt = w ? now.sec - w.sec : -1, ok = dt >= 0 && dt < 900 && !(w.miss >= 2) ? C.filter(c => c.x >= w.x - BACK && (c.x <= w.x + BACK + dt * FAST || Math.abs(c.late - w.late) <= 240)) : C;
      const s = ok.find(c => c.at) || ok.sort((a, b) => a.late - b.late)[0]; if (s) { delete s.at; out.push(s); if (mem) mem.set(i, s) } else if (w && C.length) mem.set(i, { ...w, miss: (w.miss || 0) + 1 }) // 3回続けて合わなければ、前に読んだ場所のほうがまちがっていたとみて、届いた停留所の側にもどす
    } return out;
  }
  function onLine(S, [x, y], lo, hi) { // 線の lo〜hi m の間で、(x,y) に一番近い所の道のり。OFF より遠ければ null
    let at = 0, best = null, m = OFF; for (let j = 2; j < S.length && at < hi + 1; j += 2) { const vx = S[j] - S[j - 2], vy = S[j + 1] - S[j - 1], L = Math.hypot(vx, vy); if (L && at + L > lo - 1) { const u = Math.min(1, Math.max(0, Math.max((lo - at) / L, Math.min((hi - at) / L, ((x - S[j - 2]) * vx + (y - S[j - 1]) * vy) / L / L)))), q = Math.hypot(S[j - 2] + vx * u - x, S[j - 1] + vy * u - y); if (q < m) { m = q; best = at + L * u } } at += L } return best;
  }
  // 今の遅れを知っている N。t0 は、家を出る時刻。「もしも」の100人に、どの人も今の場所にいるバスをわたす。そこから先の遅れ方は、ふだんの記録から1人ずつちがう
  function now(N, L, t0) {
    const M = { ...N, trips: N.trips.slice(), rt: new Map(L.map(s => [s.i, { ...s, t0 }])), lateMemo: new Map };
    for (const { i } of L) { // 行き方をさがす時は、来そうな時刻を使う。乗る時刻は、早めに来た時（1割目）で見る
      const t = N.base.trips[i], Q = Array.from({ length: M.days }, (_, d) => times(M, i, d)), mid = (f, k, u) => Q.map(q => q[f][k]).sort((a, b) => a - b)[M.days * u | 0]; M.trips[i] = { ...t, arr: t.arr.map((_, k) => Math.ceil(mid('arr', k, .5))), dep: t.dep.map((_, k) => Math.floor(mid('dep', k, .1))) }
    } return M;
  }
  function pinned(N, t, s, o) { // ふだんの遅れ o を、今の遅れに合わせてずらす
    const d = N.pats[t.pat].d, n = o.length, k = s.k, a = Math.max(0, Math.min(k, n - 1) - 1), here = k ? o[a] + (o[a + 1] - o[a]) * Math.min(1, Math.max(0, (s.x - d[a]) / Math.max(1, d[a + 1] - d[a]))) : o[0], gap = k ? s.late - here : Math.max(0, s.late) - here; // 始発で待っているバスは、時刻どおり（すぎていれば今）に出るとみる。ふだんの遅れ方は始発で4分ほどおそく出るが、12/21 朝の本物はどれも時刻どおりだった
    for (let j = 0; j < n; j++) if (j < k) o[j] = Math.min(o[j] + gap, Math.min(s.sec, s.t0) - 1 - t.sd[j]); else { const w = Math.min(1, Math.max(0, (HOLD[1] - (t.sa[j] + o[j] - s.sec)) / (HOLD[1] - HOLD[0]))); o[j] = Math.max(0, o[j] + gap * w, s.sec + Math.max(0, d[j] - s.x) / 14 - t.sa[j]) } return o; // 時速50km より速くは着かない
  }
  // その日の、本当の時刻。holds は待たせたバス [{trip, k, sec}]。sec は、日ごとの数の並びでもよい
  function times(N, i, day, holds) {
    const t = N.trips[i], L = late(N, i, day), n = L.length, arr = new Float64Array(n), dep = new Float64Array(n); let add = 0;
    for (let k = 0; k < n; k++) { arr[k] = Math.max(t.sa[k] + L[k] + add, k ? dep[k - 1] : 0); if (holds) for (const h of holds) if (h.trip == i && h.k == k) add += h.sec.length ? h.sec[day] : h.sec; dep[k] = Math.max(t.sd[k] + L[k] + add, arr[k]) }
    return { arr, dep };
  }
  const clock = (N, holds) => { const m = new Map; return (i, day) => { const k = i * 64 + day; return m.get(k) || m.set(k, times(N, i, day, holds)).get(k) } };

  // ---- 時刻表を信じて、一番早く着く行き方（乗る回数ごとに広げる。RAPTOR）
  function plan(N, t0, src, dstW, { v = APP, ban = null, rounds = 6 } = {}) {
    const { nS, at, pats, trips, foot } = N, best = new Float64Array(nS).fill(Infinity), tp = new Float64Array(nS).fill(Infinity), lab = new Array(nS), lp = new Array(nS); let mark = new Set, goal = Infinity, end = null;
    for (const [s, d] of src) { const t = t0 + d / v; if (t < best[s]) { best[s] = tp[s] = t; lp[s] = lab[s] = { s, start: d }; mark.add(s) } }
    for (let r = 0; r < rounds && mark.size; r++) {
      const Q = new Map; for (const s of mark) { const L = at[s]; for (let i = 0; i < L.length; i += 2) { const p = L[i]; if (ban && ban[pats[p].r]) continue; const k = Q.get(p); if (k == null || L[i + 1] < k) Q.set(p, L[i + 1]) } } const next = new Set, rode = [];
      for (const [pi, k0] of Q) {
        const p = pats[pi], st = p.st, n = st.length; let cur = -1, T = null, bk = 0, bl = null;
        for (let k = k0; k < n; k++) {
          const s = st[k]; if (cur >= 0) { const a = T.arr[k]; if (a + dstW[s] / v < goal) { goal = a + dstW[s] / v; end = { s, trip: cur, b: bk, a: k, prev: bl, last: dstW[s] } } if (a < best[s] && a < goal) { best[s] = a; lab[s] = { s, trip: cur, b: bk, a: k, prev: bl }; next.add(s); rode.push(s) } }
          if (k < n - 1 && tp[s] < Infinity && (cur < 0 || tp[s] <= T.dep[k])) { let f = -1, fd = cur < 0 ? Infinity : T.dep[k]; for (const i of p.trips) { const d = trips[i].dep[k]; if (d >= tp[s] && d < fd) { fd = d; f = i } } if (f >= 0) { cur = f; T = trips[f]; bk = k; bl = lp[s] } }
        }
      }
      for (const s of rode) { const L = lab[s]; if (L.trip == null) continue; const a = trips[L.trip].arr[L.a]; for (const [q, d] of foot[s]) { const t = a + d / v; if (t < best[q] && t < goal) { best[q] = t; lab[q] = { s: q, from: s, walk: d, prev: L }; next.add(q) } } }
      for (const s of next) { tp[s] = best[s]; lp[s] = lab[s] } mark = next;
    }
    if (!end) return null; const legs = [{ end: end.last, s: end.s }]; for (let L = end; L; L = L.prev) legs.push(L.trip != null ? { trip: L.trip, b: L.b, a: L.a } : L.from != null ? { from: L.from, s: L.s, walk: L.walk } : { s: L.s, start: L.start });
    return { arr: goal, legs: tidy(N, legs.reverse(), t0, src, v) };
  }
  // 着く時刻が同じなら、人がふつうに選ぶ形にする。乗る便は変えず、乗る所と乗りかえる所を、よゆうが一番長い所へ移す
  // （早く着くことだけを見ると、遠い停留所まで歩いて、出発地を通るバスに乗る、という答えも出るため）
  function tidy(N, legs, t0, src, v) {
    const R = legs.filter(l => l.trip != null).map(l => ({ ...l })), T = l => N.trips[l.trip], st = l => N.pats[T(l).pat].st, n = R.length, WALK = 1.5; if (!n) return legs;
    const from = new Map(src); let s0 = st(R[0])[R[0].b], d0 = legs[0].start;
    for (let pass = 0, moved = true; moved && pass < 3; pass++) {
      moved = false; const A = R[0], f = (k, d) => T(A).dep[k] - WALK * d / v; let m = f(A.b, d0);
      for (let k = 0; k < A.a; k++) { const d = from.get(st(A)[k]); if (d != null && t0 + d / v <= T(A).dep[k] && f(k, d) > m + .5) { m = f(k, d); A.b = k; s0 = st(A)[k]; d0 = d; moved = true } }
      for (let i = 1; i < n; i++) { // 前の便を a で降りて、次の便に k で乗る
        const A = R[i - 1], B = R[i], at = new Map, gap = (a, k, d) => T(B).dep[k] - T(A).arr[a] - WALK * d / v; st(B).forEach((s, k) => { if (k < B.a) (at.get(s) || at.set(s, []).get(s)).push(k) });
        const way = (x, y) => x == y ? 0 : (N.foot[x].find(q => q[0] == y) || [0, Infinity])[1]; let best = gap(A.a, B.b, way(st(A)[A.a], st(B)[B.b]));
        for (let a = A.b + 1; a < st(A).length; a++) { const x = st(A)[a]; for (const [y, d] of [[x, 0], ...N.foot[x]]) for (const k of at.get(y) || []) if (T(A).arr[a] + d / v <= T(B).dep[k] && gap(a, k, d) > best + .5) { best = gap(a, k, d); A.a = a; B.b = k; moved = true } }
      }
    }
    const out = [{ s: s0, start: d0 }]; R.forEach((l, i) => { if (i) { const x = st(R[i - 1])[R[i - 1].a], y = st(l)[l.b]; if (x != y) out.push({ from: x, s: y, walk: N.foot[x].find(q => q[0] == y)[1] }) } out.push(l) });
    out.push(legs[legs.length - 1]); return out;
  }

  // 赤＝乗りそこねてから、実際に次に乗るまで15分以上
  function redAt(seg) { for (let i = 0; i < seg.length; i++) if (seg[i][0] == 2) { const n = seg.slice(i).find(s => s[0] == 3); if (n && n[1] - seg[i][1] >= RED) return seg[i][1] } return null }
  // ---- 1人の1日。seg：[0歩く,t0,t1,道] [1待つ,t0,t1,停留所] [2乗りそこね,t,t,停留所,便,何番目] [3乗る,t0,t1,便,乗る所,降りる所]
  function run(W, me, legs) {
    const { N, dstW, real, road, total, again, miss } = W, seg = []; let t = me.t, q = legs, tries = 0, at0 = -1;
    const walk = (a, b, d) => { if (d > 1) { const e = t + d / me.v; seg.push([0, t, e, road(a, b)]); t = e } };
    if (q == 'walk') { walk(-1, -2, total); return { seg, end: t, red: null } }
    for (; ;) {
      let ok = true;
      for (const L of q) {
        if (L.start != null) { if (L.start > 1) walk(at0, L.s, L.start) } else if (L.walk != null) walk(L.from, L.s, L.walk); else if (L.end != null) walk(L.s, -2, L.end);
        else {
          const s = N.pats[N.trips[L.trip].pat].st[L.b], r = real(L.trip, me.day), go = r.dep[L.b];
          if (t > go) { seg.push([2, t, t, s, L.trip, L.b, t - go]); ok = false; if (miss && !tries && L.trip == miss.trip && L.b == miss.k && miss.next) { tries++; if (miss.next == 'walk') { walk(s, -2, dstW[s]); return { seg, end: t, red: redAt(seg) } } at0 = s; q = miss.next; break }
            const p = ++tries > 8 ? null : again(s, t), w = dstW[s] / me.v;
            if (w < Infinity && (!p || t + w < p.arr)) { walk(s, -2, dstW[s]); return { seg, end: t, red: redAt(seg) } }
            if (!p) { seg.push([1, t, 30 * 3600, s]); return { seg, end: null, red: redAt(seg) ?? t } } at0 = s; q = p.legs; break }
          if (go > t) seg.push([1, t, go, s]); t = r.arr[L.a]; seg.push([3, go, t, L.trip, L.b, L.a]);
        }
      }
      if (ok) break;
    }
    return { seg, end: t, red: redAt(seg) };
  }
  const person = (N, kind, t0, i, scout, jit = 180) => { // jit：出発を何秒までずらすか
    const r = rng(kind, i, scout ? 9 : 1), [m, sd] = KIND[kind]; return { t: t0 + Math.round(r() * jit), v: Math.max(m * .6, m + sd * gauss(r)) / 60, day: i % N.days, pick: r() } };

  // 出発地と行き先の道、使える停留所
  function ends(N, o, d) {
    const a = snap(N, o), b = snap(N, d); if (!a || !b) return null; const ow = walkFrom(N, a.node, FAR), dw = walkFrom(N, b.node, FAR);
    const near = w => { const L = stopsNear(N, w, FAR), m = Math.min(...L.map(q => q[1])), r = Math.max(NEAR, m + 300); return L.filter(q => q[1] <= r) };
    return { a, b, ow, dw, total: ow.dist[b.node], src: near(ow), dstW: perStop(N, near(dw)) };
  }
  // 時刻表どおりなら due までに着ける、一番おそい出発（分の単位）。歩くのがおそい日でも乗れるように、ばらつきの2つぶん おそい速さで見る
  // 間に合う便がない時は、一番早く着く行き方を soon をつけて返す
  function latest(N, { o, d, due, kind }) {
    const E = ends(N, o, d); if (!E) return null; const v = (KIND[kind][0] - 2 * KIND[kind][1]) / 60, arr = m => { const p = plan(N, m * 60, E.src, E.dstW, { v }); return Math.min(p ? p.arr : Infinity, E.total <= FAR ? m * 60 + E.total / v : Infinity) };
    const find = due => { let a = 4 * 60, b = Math.floor(due / 60) + 1; if (arr(a) > due) return null; while (b - a > 1) { const m = a + b >> 1; arr(m) <= due ? a = m : b = m } return { t0: a * 60, arr: arr(a) } };
    const q = find(due); if (q) return q; const first = arr(4 * 60); return first < Infinity ? { ...find(first), soon: true } : null;
  }
  // 予約の時刻 due で見なおす。赤＝due に着いていない人。赤くなる時は、一番長く待つことになった乗りそこね（なければ due）
  function judge(r, due) {
    for (const p of r.people) {
      p.red = null; if (p.end != null && p.end <= due) continue; let top = -1; p.red = due;
      p.seg.forEach((s, i) => { if (s[0] != 2) return; const n = p.seg.slice(i).find(q => q[0] == 3), w = n ? n[1] - s[1] : 1e9; if (w > top) { top = w; p.red = s[1] } });
    } return r;
  }

  // ---- 400人。keep と plans を渡すと、行き方は前のまま（バスを待たせたとき用）
  function crowd(N, { o, d, t0, kind, holds = null, keep = null, plans = null, jit = 180, n = PEOPLE, miss = null }) {
    const E = ends(N, o, d); if (!E) return null; const { a, b, ow, dw, total, src, dstW } = E, paths = [], pix = new Map, trees = new Map;
    const road = (f, g) => { const k = f + '_' + g; let i = pix.get(k); if (i != null) return i; let P; const S = s => [N.S[s * 2], N.S[s * 2 + 1]];
      if (f == -1) P = g == -2 ? trace(N, ow, b.node) : [...trace(N, ow, N.node[g]), ...S(g)]; else if (g == -2) { const q = trace(N, dw, N.node[f]); P = [...S(f)]; for (let j = q.length - 2; j >= 0; j -= 2) P.push(q[j], q[j + 1]) }
      else if (N.node[f] < 0 || N.node[g] < 0) P = [...S(f), ...S(g)]; else { if (!trees.has(f)) trees.set(f, walkFrom(N, N.node[f], FOOT)); P = [...S(f), ...trace(N, trees.get(f), N.node[g]), ...S(g)] }
      paths.push(P); pix.set(k, i = paths.length - 1); return i };
    // 乗りそこねたあとの行き方。自分の歩く速さはわかっている。20秒きざみで覚えておき、同じ計算をくり返さない
    const memo = new Map, v0 = KIND[kind][0] / 60, again = (s, t) => { const q = Math.ceil(t / 20), k = s * 8192 + q; if (!memo.has(k)) memo.set(k, plan(N, q * 20, [[s, 0], ...N.foot[s]], dstW, { v: v0 })); return memo.get(k) };
    const W = { N, dstW, real: clock(N, holds), road, total, again, miss };
    if (!plans) {
      plans = []; const seen = new Set, add = (legs, sig) => { if (!seen.has(sig)) { seen.add(sig); plans.push({ legs }) } }, own = KIND[kind][0] / 60; if (total <= FAR) add('walk', 'walk');
      for (let i = 0; i < 90; i++) { const r = rng(kind, i, 77), ban = i < 4 ? null : Uint8Array.from({ length: N.nR }, () => r() < .22 ? 1 : 0), p = plan(N, t0 + (i < 4 ? i * 60 : r() * 180), src, dstW, { v: i & 1 ? own : Math.min(APP, own * 1.15), ban }); if (p) add(p.legs, JSON.stringify(p.legs)) }
      const W0 = { ...W, real: holds ? clock(N, null) : W.real }, sc = Array.from({ length: SCOUT }, (_, i) => person(N, kind, t0, i, 1, jit));
      for (const p of plans) { const e = sc.map(m => { const r = run(W0, m, p.legs); return r.end == null ? NEVER : r.end - t0 }).sort((x, y) => x - y); p.q80 = e[SCOUT * .8 | 0] }
      plans.sort((x, y) => x.q80 - y.q80); plans = plans.slice(0, 24);
    }
    const q0 = plans.length ? plans[0].q80 : 0, tau = Math.max(40, Math.min(240, q0 * .06)), weight = plans.map(p => Math.exp(-(p.q80 - q0) / tau)), first = plans.map(p => p.legs == 'walk' ? null : [p.legs[0].start, N.trips[p.legs[1].trip].dep[p.legs[1].b]]), people = [];
    for (let i = 0; i < n; i++) {
      const me = person(N, kind, t0, i, 0, jit); let j = keep ? keep[i] : -1; if (miss && miss.start != null) me.t = W.real(miss.trip, me.day).dep[miss.k] + GONE - miss.start / me.v;
      if (!keep && plans.length) { const w = weight.map((v, k) => first[k] && me.t + first[k][0] / me.v > first[k][1] ? 0 : v); let s = w.reduce((x, y) => x + y, 0) * me.pick; if (s > 0) { for (j = 0; j < w.length - 1 && (s -= w[j]) > 0; j++); } }
      let legs = j >= 0 ? plans[j].legs : (plan(N, me.t, src, dstW, { v: me.v }) || {}).legs; const r = legs ? run(W, me, legs) : { seg: [[2, me.t, me.t, -1, -1, 0, 0], [1, me.t, 30 * 3600, -1]], end: null, red: me.t }; r.plan = j; r.day = me.day; if (r.end == null && r.red == null) r.red = r.seg[0][1]; people.push(r);
    }
    return { o: [a.x, a.y], d: [b.x, b.y], t0, kind, people, plans, paths };
  }
  // 間に合った人の中で、一番多い行き方。rides：乗った便 [便, 乗る所, 降りる所]
  function main(N, r) {
    const sig = p => p.seg.filter(s => s[0] == 3).map(s => s.slice(3, 6).join('_')).join('/'), c = new Map; for (const p of r.people) if (p.red == null && p.plan >= 0) { const k = sig(p), e = c.get(k) || c.set(k, { n: 0, p }).get(k); e.n++ }
    for (const { p } of [...c.values()].sort((x, y) => y.n - x.n)) { const legs = r.plans[p.plan].legs, rides = legs == 'walk' ? [] : legs.filter(l => l.trip != null).map(l => [l.trip, l.b, l.a]); return rides.map(x => x.join('_')).join('/') == sig(p) ? { legs, rides } : null } return null;
  }
  // 目ざした行き方。間に合った人がいればその中で、いなければ全員の中で、一番多いもの
  function course(N, r) {
    const w = main(N, r); if (w) return w; const c = new Map; for (const p of r.people) if (p.plan >= 0) c.set(p.plan, (c.get(p.plan) || 0) + 1); const top = [...c].sort((x, y) => y[1] - x[1])[0]; if (!top) return null;
    const legs = r.plans[top[0]].legs; return { legs, rides: legs == 'walk' ? [] : legs.filter(l => l.trip != null).map(l => [l.trip, l.b, l.a]) };
  }
  // 乗る所ごとに、乗りものが出るまで何秒のこして来たか（おそい順）。0より小さい人は、乗りおくれた人。そこまで来ていない人は入れない
  const spare = (r, rides) => rides.map(([trip, k]) => { const L = []; for (const p of r.people) { let t = r.t0; for (const s of p.seg) { if (s[0] == 3) { if (s[3] == trip && s[4] == k) { L.push(s[1] - t); break } t = s[2] } else if (s[0] == 0) t = s[2]; else if (s[0] == 2 && s[4] == trip && s[5] == k) { L.push(-Math.max(.001, s[6])); break } } } return L.sort((x, y) => x - y) });
  // 1本目に乗れる、一番おそい出発（分の単位）。歩くのがおそい日でも乗れるように見る（latest と同じ）
  // 出る時刻：乗るバスに、おそめに歩いても間に合う時刻。今の遅れを見ている時は、安全なほうにそろえる（12/21 の朝、遅れを取りもどしたバスに乗りおくれる答えが多かった）
  //  時刻表の時刻がまだ先：それよりおそくはしない。すぎている（遅れているバスに、まだ乗れる時）：1分のゆとりをとる
  const leave = (N, legs, kind) => { const l = legs.find(l => l.trip != null), r = N.rt && N.rt.get(l.trip), plan = N.base.trips[l.trip].sd[l.b], d = N.trips[l.trip].dep[l.b], at = !r ? d : plan > r.t0 ? Math.min(d, plan) : d - 60; return Math.floor((at - legs[0].start * 60 / (KIND[kind][0] - 2 * KIND[kind][1])) / 60) * 60 };
  // もし、legs の i 番目の乗りものに乗りおくれたら。前の乗りもの（1本目なら、家を出るの）がおくれて、そのバスが出てすぐに来たことにする。
  // 選べる次の手を、それぞれ n 人で試し、おそく着いた場合（9割目の人）でも早い順にならべる。wait：同じ路線の次を待つ手。slack：前の乗りものが何秒おくれるまでなら、乗りつげるか
  function missed(N, { o, d, t0, kind, legs, i, due, n = 100 }) {
    const E = ends(N, o, d), R = legs.filter(l => l.trip != null), { trip, b: k } = R[i], own = N.pats[N.trips[trip].pat], s = own.st[k], go = N.trips[trip].dep[k], [m, sd] = KIND[kind], v = m / 60, real = clock(N, null); let holds = null, slack = null, start = null;
    if (i) {
      const A = R[i - 1], x = N.pats[N.trips[A.trip].pat].st[A.a], w = x == s ? 0 : N.foot[x].find(q => q[0] == s)[1]; slack = Math.max(0, go - N.trips[A.trip].arr[A.a] - w * 60 / (m - 2 * sd));
      holds = [{ trip: A.trip, k: Math.max(0, A.b - 1), sec: Array.from({ length: N.days }, (_, day) => Math.max(0, real(trip, day).dep[k] + GONE - real(A.trip, day).arr[A.a] - w * 60 / (m + 2 * sd))) }];
    } else start = legs[0].start;
    // 1本目に乗りおくれた時は、出発地と同じく、1200m まで歩いて行ける停留所もさがす（450m だと、ものさしに出ている行き方を、次の手で見落とすことがあった）
    const O = new Map, trips = p => p.legs.filter(l => l.trip != null), r1 = l => N.pats[N.trips[l[0].trip].pat].r, near = !i && N.node[s] >= 0 ? stopsNear(N, walkFrom(N, N.node[s], NEAR), NEAR) : [[s, 0], ...N.foot[s]], find = ban => { const p = plan(N, go + 60, near, E.dstW, { v, ban: ban && Uint8Array.from({ length: N.nR }, (_, r) => ban(r) ? 1 : 0) }); if (p) { const l = trips(p), k = l.map(x => x.trip).join('/'); if (!O.has(k)) O.set(k, { legs: p.legs, rides: l.length, wait: r1(l) == own.r }); return r1(l) } };
    const f = find(null); if (f != null) { find(r => r != own.r); const g = find(r => r == f); if (g != null) find(r => r == f || r == g) } if (E.dstW[s] < Infinity) O.set('walk', { legs: 'walk', rides: 0, wait: false }); if (!O.size) O.set('', { legs: null, rides: 0, wait: false });
    const opts = [...O.values()]; for (const q of opts) { q.r = judge(crowd(N, { o, d, t0, kind, jit: 0, n, holds, plans: [{ legs }], keep: Array(n).fill(0), miss: { trip, k, start, next: q.legs } }), due); const e = q.r.people.map(p => p.end ?? 1e9).sort((x, y) => x - y); q.late = e[n * .9 | 0]; q.mid = e[n >> 1] }
    const best = Math.min(...opts.map(q => q.late)), top = opts.filter(q => q.late <= best + 120).sort((x, y) => x.rides - y.rides || x.mid - y.mid)[0]; opts.sort((x, y) => (y == top) - (x == top) || y.wait - x.wait || x.late - y.late);
    return { trip, k, stop: s, slack, holds, opts: opts.slice(0, 3) };
  }
  // 一番たくさんの人が、赤くなるきっかけになったバスと停留所
  function worst(r) {
    const c = new Map; for (const p of r.people) if (p.red != null) for (const s of p.seg) if (s[0] == 2 && s[1] == p.red && s[4] >= 0) { const k = s[4] + '_' + s[5], q = c.get(k) || c.set(k, { trip: s[4], k: s[5], stop: s[3], n: 0, by: [] }).get(k); q.n++; q.by.push(s[6]) }
    let m = null; for (const q of c.values()) if (!m || q.n > m.n) m = q; if (m) m.by.sort((a, b) => a - b); return m;
  }
  return { KX, KY, BOX, KIND, RED, xy, rng, load, day, later, week, jst, spots, now, ends, snap, walkFrom, stopsNear, perStop, late, times, plan, run, latest, judge, crowd, worst, main, course, spare, leave, missed, recorded };
})();
if (typeof module != 'undefined') module.exports = Core;
