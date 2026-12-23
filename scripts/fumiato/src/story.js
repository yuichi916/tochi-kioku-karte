// 計算の結果（Core.crowd）を、絵で使う形にする：乗り物の場所、人の場所、踏みあとの粒。ここから先の長さは km
let N, holds = null; const clocks = new Map, reps = new Map, shapes = new Map;
// 同じ便でも、日によって遅れがちがう。絵には、まん中くらいの遅れの日を使う
function repDay(i) {
  let d = reps.get(i); if (d != null) return d; const L = []; for (let q = 0; q < N.days; q++) { const l = Core.late(N, i, q); L.push([l.reduce((a, b) => a + b, 0), q]) }
  L.sort((a, b) => a[0] - b[0]); d = L[L.length >> 1][1]; reps.set(i, d); return d
}
const clockOf = i => clocks.get(i) || clocks.set(i, Core.times(N, i, repDay(i), holds)).get(i);
function setHolds(h) { for (const q of [...(holds || []), ...(h || [])]) clocks.delete(q.trip); holds = h }
const line = a => { const p = [], d = [0]; for (let i = 0; i < a.length; i += 2) p.push([a[i] / 1000, a[i + 1] / 1000]); for (let i = 1; i < p.length; i++) d.push(d[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1])); return { p, d } };
const shapeOf = s => shapes.get(s) || shapes.set(s, line(N.net.shapes[s])).get(s);
function along({ p, d }, q) { // 線の上の、はじめから q km の所 → [x, y, 向き]
  let a = 0, b = d.length - 1; if (b < 1) return [p[0][0], p[0][1], 0]; q = cl(q, 0, d[b] - 1e-6); while (b - a > 1) { const m = a + b >> 1; d[m] <= q ? a = m : b = m }
  const u = (q - d[a]) / (d[b] - d[a] || 1), dx = p[b][0] - p[a][0], dy = p[b][1] - p[a][1]; return [p[a][0] + dx * u, p[a][1] + dy * u, Math.atan2(dy, dx)]
}
// 時刻 t に、便 i が形の上のどこにいるか（km）。走っていなければ null
function rideAt(i, t) {
  const { arr, dep } = clockOf(i), D = N.pats[N.trips[i].pat].d, n = arr.length; if (t < dep[0] || t > arr[n - 1]) return null; let a = 0, b = n - 1;
  while (b - a > 1) { const m = a + b >> 1; arr[m] <= t ? a = m : b = m } if (t >= arr[b]) return D[b] / 1000; return (t <= dep[a] ? D[a] : D[a] + (D[b] - D[a]) * (t - dep[a]) / Math.max(1, arr[b] - dep[a])) / 1000
}
const vehAt = (i, t) => { const q = rideAt(i, t); return q == null ? null : along(shapeOf(N.pats[N.trips[i].pat].s), q) };
const stopAt = s => [N.S[s * 2] / 1000, N.S[s * 2 + 1] / 1000];

function story(r) {
  const walks = r.paths.map(line), far = Math.hypot(r.o[0] - r.d[0], r.o[1] - r.d[1]) / 1000; seed = 31;
  const people = r.people.map((p, i) => ({ i, id: i, seg: p.seg, end: p.end ?? Infinity, red: p.red, plan: p.plan, a: rnd() * 6.283, r: Math.sqrt(rnd()), ph: rnd() * 4 }));
  return { r, kind: r.kind, t0: r.t0, me: r.o.map(v => v / 1000), go: r.d.map(v => v / 1000), far, walks, people, show: people.slice(0, 100) /* 4人おきに選ぶと、記録の日が4や8のとき、決まった日の人だけになる */, worst: Core.worst(r) }
}
// 人の場所。v があれば、その便に乗っている
function at(s, p, t) {
  const g = p.seg; if (t >= p.end) return null; if (t < g[0][1]) return { x: s.me[0], y: s.me[1], wait: 1, key: -1 };
  for (let i = g.length - 1; i >= 0; i--) {
    const q = g[i]; if (q[0] == 2 || t < q[1]) continue; if (q[0] == 3) return { v: q[3] };
    if (q[0] == 1) { const [x, y] = q[3] < 0 ? s.me : stopAt(q[3]); return { x, y, wait: 1, key: q[3] } }
    const w = s.walks[q[3]], u = cl((t - q[1]) / Math.max(1, q[2] - q[1])), v = along(w, u * w.d[w.d.length - 1]); return { x: v[0], y: v[1], wait: 0, dir: v[2] }
  } return null
}

// ---- 踏みあとの粒：[時刻, x, y, 半径（負なら赤）, 濃さ]。時刻の順に並べておくと、太陽を戻したときもすぐ描き直せる
function dots(s) {
  const A = [], on = new Map, k = cl(s.far / 9, .5, 1.1); seed = 77;
  for (const p of s.people) for (const g of p.seg) {
    if (g[0] == 0) { const w = s.walks[g[3]], L = w.d[w.d.length - 1], n = Math.max(1, L / .016 | 0), o = (p.r - .5) * .03 * k; for (let i = 0; i <= n; i++) { const u = i / n, v = along(w, u * L); A.push([mix(g[1], g[2], u), v[0] - Math.sin(v[2]) * o, v[1] + Math.cos(v[2]) * o, .026 * k, .034]) } }
    else if (g[0] == 3) { if (!on.has(g[3])) on.set(g[3], []); on.get(g[3]).push(g[4], g[5]) }
    else if (g[0] == 1 && p.red != null && g[1] >= p.red && g[3] >= 0 && Math.min(g[2], s.t0 + 18e3) - g[1] > 600) { const [x, y] = stopAt(g[3]), e = Math.min(g[2], g[1] + 3600); for (let i = 0; i < 3; i++) { const r = Math.sqrt(rnd()) * .22 * k, a = rnd() * 6.28; A.push([mix(g[1], e, rnd()), x + Math.cos(a) * r, y + Math.sin(a) * r, -.075 * k, .010 * Math.min(4, (e - g[1]) / 600)]) } }
  }
  for (const [i, e] of on) {
    const pat = N.pats[N.trips[i].pat], D = pat.d, sh = shapeOf(pat.s), { arr, dep } = clockOf(i), cnt = new Int32Array(D.length); for (let q = 0; q < e.length; q += 2) for (let z = e[q]; z < e[q + 1]; z++) cnt[z]++;
    for (let z = 0; z < D.length - 1; z++) { const n = cnt[z]; if (!n) continue; const a = D[z] / 1000, L = D[z + 1] / 1000 - a, m = Math.max(1, Math.ceil(L / .022)), w = (.014 + .088 * Math.sqrt(n / 400)) * k, c = 1 + Math.ceil(Math.sqrt(n) * .16); for (let q = 0; q < m; q++) { const u = q / m, v = along(sh, a + L * u), t = mix(dep[z], arr[z + 1], u); for (let h = 0; h < c; h++) { const f = rnd() * 6.28, r = w * Math.sqrt(rnd()); A.push([t, v[0] + Math.cos(f) * r, v[1] + Math.sin(f) * r, (.022 + .022 * Math.sqrt(n / 400)) * k, cl(n / 90, .09, .5)]) } } }
  }
  return A.sort((a, b) => a[0] - b[0])
}
const WS = small ? 1280 : 2048;
let wt, wf, wid = 0, wk = -1, wn = 0;
function wearOf(s) {
  if (s.wear) return s.wear; const A = dots(s); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; const f = new Float32Array(A.length * 4);
  A.forEach((q, i) => { f.set(q.slice(1), i * 4); if (q[1] < x0) x0 = q[1]; if (q[1] > x1) x1 = q[1]; if (q[2] < y0) y0 = q[2]; if (q[2] > y1) y1 = q[2] });
  if (!A.length) x0 = y0 = -1, x1 = y1 = 1; const L = Math.max(x1 - x0, y1 - y0) / 2 + .4, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, b = buf(f);
  return s.wear = { id: ++wid, b, we: [cx - L, cy - L, cx + L, cy + L], A, t: Float64Array.from(A, q => q[0]), vao: vao(P.wear, [['a', b, 4, 16, 0]]) }
}
function dropWear(s) { if (s && s.wear) { gl.deleteBuffer(s.wear.b); gl.deleteVertexArray(s.wear.vao); s.wear = null } }
function drawWear(s, t) {
  const w = wearOf(s); let a = 0, b = w.t.length; while (a < b) { const m = a + b >> 1; w.t[m] <= t ? a = m + 1 : b = m }
  gl.bindFramebuffer(gl.FRAMEBUFFER, wf); gl.viewport(0, 0, WS, WS);
  if (wk != w.id || a < wn) { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); wn = 0; wk = w.id }
  if (a > wn) { gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); use(P.wear); U({ uWE: w.we, uS: WS / (w.we[2] - w.we[0]) }); gl.bindVertexArray(w.vao); gl.drawArrays(gl.POINTS, wn, a - wn); wn = a; gl.disable(gl.BLEND) }
  return w.we
}
