// 色：夕方 → 日の入り → たそがれ → 夜（出発してからの分）
const KEY = [
  [0, '#4f8fa8', '#a8cdc2', '#f6e3ae', '#2b6d8c', '#8dbcb9', '#c3c46f', '#7ba25c', '#2f6150', '#f6ecd2', '#fff6df', 0],
  [30, '#4a7fa0', '#d9c9a0', '#f8c877', '#2f668a', '#c9b98e', '#c7b163', '#8b9550', '#35584c', '#f8e6c2', '#fff3d6', 0],
  [44, '#3c5f8f', '#e0937a', '#f8ad5a', '#335a86', '#dd9c78', '#b88d58', '#7b6f4a', '#31474a', '#f1cda6', '#ffeccb', .12],
  [62, '#20366e', '#6a679c', '#e09a83', '#1f3f70', '#867ca2', '#66708a', '#445f6c', '#1b3346', '#a4a4c0', '#f8e3bd', .6],
  [90, '#0c1a42', '#1f3769', '#4b6b9c', '#0f2a56', '#34548a', '#2c4a66', '#213f55', '#0c2133', '#4e658c', '#f6ddaa', 1],
  [170, '#081231', '#172b58', '#39578a', '#0b2149', '#2a477b', '#25415c', '#1b374c', '#0a1c2c', '#42587e', '#f6ddaa', 1]
].map(r => r.map((v, i) => i > 0 && i < 11 ? hex(v) : v));
function pal(m) {
  let i = 1; while (i < KEY.length - 1 && m > KEY[i][0]) i++; const a = KEY[i - 1], b = KEY[i], u = ss(a[0], b[0], m), g = j => mix3(a[j], b[j], u);
  return { cTop: g(1), cMid: g(2), cHor: g(3), cSeaN: g(4), cSeaF: g(5), cField: g(6), cForL: g(7), cForD: g(8), cMist: g(9), cTrail: g(10), uSunC: m < 50 ? mix3(hex('#f0683a'), hex('#dd3d26'), cl(m / 44)) : hex('#f8efcf'), uNight: mix(a[11], b[11], u) }
}

// ---- カメラ：手前が出発地、奥が行き先。view = {x, y（手前の点）, az（向き）, L（奥までの長さ）, u（0＝近く、1＝町全体）, tilt（1＝近くで空も見える）}
const C = .0014; let W, H, dpr, ssa, cam, fb, view, tw;
function frameOf(me, go, u = 1) { const dx = go[0] - me[0], dy = go[1] - me[1], d = Math.hypot(dx, dy) || .01, L = Math.max(3.2, d), k = (L - d) / 2; return { x: me[0] - dx / d * k, y: me[1] - dy / d * k, az: Math.atan2(dy, dx), L, u } }
// 道ぜんぶが画面に入る向き・広さ・横のずれを選ぶ。空（上）と、左下の人の所はあける
function fitView(pts, me, go) {
  const b0 = frameOf(me, go), keep = view, mx = W * .05, tx = W < H ? W * .50 : W * .24; let best = b0, bc = 1e9;
  for (const k of [1, 1.12, 1.28, 1.5, 1.8]) for (let a = -.6; a <= .61; a += .12) for (let l = -.45; l <= .46; l += .09) {
    const az = b0.az + a, L = b0.L * k, x = b0.x - Math.sin(b0.az) * l * b0.L, y = b0.y + Math.cos(b0.az) * l * b0.L; view = { x, y, az, L, u: 1 }; camera(); let c = (k - 1) * 1.3 + Math.abs(a) * .5 + Math.abs(l) * .4; const hy = cam.hor * H;
    for (const p of pts) { const q = pr(p[0], p[1]); if (q[2] < .2) { c += 3; continue } const ox = Math.max(mx - q[0], q[0] - W + mx, 0) / W, oy = Math.max(H * .05 - q[1], q[1] - hy + H * .015, 0) / H, ow = q[0] < tx && q[1] < H * .15 ? .10 : 0; c += (ox * 14 + oy * 14 + ow) * 12 / pts.length * (p[2] || 1); if (c > bc) break }
    if (c < bc) { bc = c; best = { x, y, az, L, u: 1 } }
  } view = keep; return best
}
function moveCam(to, dur) { if (!view || dur <= 0) { view = { ...to }; tw = null; return } tw = { a: { ...view }, b: to, t: 0, dur } }
function stepCam(dt) {
  if (!tw) return; tw.t += dt; const { a, b } = tw, q = cl(tw.t / tw.dur), u = ease(q); let da = (b.az - a.az) % 6.28319; if (da > Math.PI) da -= 6.28319; if (da < -Math.PI) da += 6.28319;
  view = { x: mix(a.x, b.x, u), y: mix(a.y, b.y, u), az: a.az + da * u, L: a.L * (b.L / a.L) ** u, u: mix(a.u, b.u, q), tilt: mix(a.tilt || 0, b.tilt || 0, u) }; if (q >= 1) tw = null
}
function camera() {
  const { x: mx, y: my, az: dir, L, u, tilt = 0 } = view, asp = W / H, por = asp < .9, fov = (por ? 58 : 42) * Math.PI / 180, tf = Math.tan(fov / 2), pit = (por ? 27 : 19.5) * Math.PI / 180;
  const a1 = pit + Math.atan((2 * (por ? .70 : .80) - 1) * tf), a2 = pit + Math.atan((2 * (por ? .43 : .475) - 1) * tf), B1 = L * Math.tan(a2) / (Math.tan(a1) - Math.tan(a2)), H1 = B1 * Math.tan(a1);
  const q = ease(u), az = dir + mix(0, por ? .25 : .10, q), B = mix(1.15, B1, q), h = mix(mix(.62, .38, tilt), H1, q ** 1.15), pi = mix((21 - 10 * tilt) * Math.PI / 180, pit, q), f = [Math.cos(az), -Math.sin(az)];
  const side = mix(-.12, por ? .5 : .35, q) * Math.min(1, L / 8 + q * 0 + .2), ex = mx - f[0] * B - f[1] * side, ez = -my - f[1] * B + f[0] * side, ey = Math.max(h + hAt(mx, my) * (1 - q), hAt(ex, -ez) + .16);
  const F = [f[0] * Math.cos(pi), -Math.sin(pi), f[1] * Math.cos(pi)], R = [-f[1], 0, f[0]], Up = [R[1] * F[2] - R[2] * F[1], R[2] * F[0] - R[0] * F[2], R[0] * F[1] - R[1] * F[0]];
  const n = .08, fa = 260, V = new Float32Array([R[0], Up[0], -F[0], 0, R[1], Up[1], -F[1], 0, R[2], Up[2], -F[2], 0, -(R[0] * ex + R[1] * ey + R[2] * ez), -(Up[0] * ex + Up[1] * ey + Up[2] * ez), F[0] * ex + F[1] * ey + F[2] * ez, 1]), PM = new Float32Array([1 / (tf * asp), 0, 0, 0, 0, 1 / tf, 0, 0, 0, 0, -(fa + n) / (fa - n), -1, 0, 0, -2 * fa * n / (fa - n), 0]);
  const cc = mix(.0005, C, q), dip = 2 * Math.sqrt(Math.max(.0001, ey * cc)); cam = { VP: mul(PM, V), e: [ex, ey, ez], F, R, Up, tf, asp, f, foc: H / 2 / tf, hor: .5 + .5 * Math.tan(pi - Math.atan(dip)) / tf, C: cc, q }
}
// 町の点 → 画面の点（画素、下から上へ）。最後の値は「1km が何画素か」
function pr(x, y, up = 0) { const h = hAt(x, y) + .004 + up, z = -y, dx = x - cam.e[0], dz = z - cam.e[2], Y = h - cam.C * (dx * dx + dz * dz), m = cam.VP, w = m[3] * x + m[7] * Y + m[11] * z + m[15]; return [(m[0] * x + m[4] * Y + m[8] * z + m[12]) / w * .5 * W + W / 2, (m[1] * x + m[5] * Y + m[9] * z + m[13]) / w * .5 * H + H / 2, w, cam.foc / w] }
// 画面の点 → 町の点。視線を少しずつのばして、地面にぶつかる所を探す。空なら null
function pick(px, py) {
  const a = (px / W * 2 - 1) * cam.tf * cam.asp, b = (py / H * 2 - 1) * cam.tf, d = [0, 1, 2].map(i => cam.F[i] + cam.R[i] * a + cam.Up[i] * b), over = s => { const x = cam.e[0] + d[0] * s, z = cam.e[2] + d[2] * s, q = (d[0] * s) ** 2 + (d[2] * s) ** 2; return cam.e[1] + d[1] * s - (hAt(x, -z) - cam.C * q) };
  let s0 = .1, s1 = 0; for (let s = .1; s < 60; s *= 1.05) { if (over(s) < 0) { s1 = s; break } s0 = s } if (!s1) return null; for (let i = 0; i < 14; i++) { const m = (s0 + s1) / 2; over(m) < 0 ? s1 = m : s0 = m } return [cam.e[0] + d[0] * s1, -(cam.e[2] + d[2] * s1)]
}
function resize() {
  dpr = Math.min(devicePixelRatio || 1, 2); W = Math.round(innerWidth * dpr); H = Math.round(innerHeight * dpr); cv.width = W; cv.height = H; ssa = small ? 1 : dpr > 1.4 ? 1 : 1.5; const w = W * ssa | 0, h = H * ssa | 0; if (fb) { gl.deleteFramebuffer(fb.f); gl.deleteTexture(fb.c); gl.deleteTexture(fb.d) }
  fb = { w, h, c: tex(w, h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, null), d: tex(w, h, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null, gl.NEAREST), f: gl.createFramebuffer() }; gl.bindFramebuffer(gl.FRAMEBUFFER, fb.f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, fb.c, 0); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, fb.d, 0); lampAt.forEach(m => m.clear())
}

// ---- 空＝時間。左から右へ太陽が動き、着いた人の灯りが、着いた時刻の所にならぶ
const G = { kind: 1, T: 0, span: 6000, intro: 0, stories: [null, null, null], done: [0, 0, 0], full: false, mode: 'load', hold: null, me: [0, 0], go: [1, 1], drag: null, hot: null, hint: null, dots: null }, INTRO = 5.2;
const skyX = t => mix(W * .09, W * .93, Math.min(1.06, t / G.span)), skyY = t => { const m = t / 60, hy = cam.hor * H, top = H - hy; return m < 50 ? hy + top * mix(.60, -.10, ease(cl(m / 50))) : hy + top * mix(-.12, .66, ss(50, 112, m)) };
function swarm(s, hh, R) { // 灯りを、着いた時刻にできるだけ近い所へ、重ならないように置く
  const key = [W, H, hh | 0, R, G.span].join(); if (s.sw && s.sw.key == key) return s.sw; const L = s.show.filter(p => p.end < 1e9).sort((a, b) => a.end - b.end); let sp = (W / dpr < 700 ? 20 : 34) * dpr, pos;
  for (; ; sp *= .93) {
    pos = new Map; const used = new Set; let lo = 0, hi = 0;
    for (const p of L) { const x0 = skyX(p.end - s.t0) / sp; let best = null, bc = 1e9; for (let r = -30; r <= 30; r++) { const e = r * r * (R > 1 ? 1 : .5); if (e > bc) continue; const off = r & 1 ? .5 : 0, c0 = Math.round(x0 - off); for (let c = c0 - 18; c <= c0 + 14; c++) { if ((c + off + .8) * sp > W) break; const dx = c + off - x0, q = dx * dx * (R > 1 ? .28 : .42) + e; if (q < bc && !used.has(r * 1000 + c)) { bc = q; best = [r, c, c + off] } } } if (!best) continue; used.add(best[0] * 1000 + best[1]); lo = Math.min(lo, best[0]); hi = Math.max(hi, best[0]); pos.set(p.id, [(best[2] + Math.sin(p.id * 7.3) * .10) * sp, (best[0] * .94 + Math.sin(p.id * 3.1) * .10) * sp]) }
    if ((hi - lo + 1.2) * .94 * sp <= hh || sp < 4) break
  } return s.sw = { key, pos, sp }
}
const lampAt = [new Map, new Map, new Map]; let clock = 0, lastDt = 0;
const HEX = { tram: hex('#2f7d6c'), tram0: hex('#7fa69a'), bus: hex('#c8372b'), bus0: hex('#c98f7d') };
function render() {
  camera(); const s = G.stories[G.kind], t = G.T, abs = s.t0 + t, m = t / 60, pa = pal(m), night = pa.uNight, intr = G.mode == 'go' && G.intro < INTRO, full = G.full, hold = G.hold, still = G.mode == 'drag' || G.mode == 'wait', atEnd = G.mode == 'end';
  const sun = [skyX(t) / W, skyY(t) / H, Math.min(W, H) * (m < 50 ? .046 : .036)], uL = night > .5 ? [-.42, .72, .55] : [-.62, .52, .58], WE = drawWear(G.hold && G.hold.base || s, still ? 1e9 : intr ? -1 : abs);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb.f); gl.viewport(0, 0, fb.w, fb.h); gl.clear(gl.DEPTH_BUFFER_BIT); gl.disable(gl.DEPTH_TEST); const cm = { ...pa, uT: clock, uVP: cam.VP, uCam: cam.e, uC: cam.C, uE: E, uL, uEX: EX, uMoon: m >= 50 ? 1 : 0, uSun: sun, uR: [fb.w, fb.h] };
  use(P.sky); U({ ...cm, uHor: cam.hor - .012, uSun: [sun[0], sun[1], sun[2] * ssa] }); gl.bindVertexArray(P.q); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  gl.enable(gl.DEPTH_TEST); const arr = s.show.filter(p => p.end < 1e9 && (full || abs > p.end + 150)), e0 = arr.filter(p => p.red == null), e1 = arr.filter(p => p.red != null), gx = a => a.length ? a.reduce((q, p) => q + skyX(p.end - s.t0) / W, 0) / a.length : -1;
  use(P.sea); bindT(1, mT); U({ ...cm, uM: 1, uFw: [cam.f[0], 0, cam.f[1]], uGl: [gx(e0), .022, cl(e0.length / 30) * night, gx(e1)], uLamps: cl(e1.length / 30) * night }); gl.bindVertexArray(sv); gl.drawElements(gl.TRIANGLES, sn, gl.UNSIGNED_INT, 0);
  use(P.land); bindT(0, hT); bindT(2, wt); U({ ...cm, uH: 0, uM: 1, uW: 2, uWE: WE }); gl.bindVertexArray(lv); gl.drawElements(gl.TRIANGLES, ln, gl.UNSIGNED_INT, 0);
  use(P.box); const hq = ss(.35, 1, cam.q); U({ ...cm, uBus: 0, uSz: mix(1, 1.6, hq) * cl(view.L / 8, .6, 1) }); gl.bindVertexArray(bv); gl.drawArraysInstanced(gl.TRIANGLES, 0, house.length / 6, nb); if (hq < .98) { U({ uSz: 1 - hq }); gl.bindVertexArray(bv2); gl.drawArraysInstanced(gl.TRIANGLES, 0, house.length / 6, nb2) }

  // 乗り物
  const GL = [], S = [], bubs = [], on = new Map, B = [], where = []; if (!intr && !still) for (const p of s.people) { if (abs >= p.end) continue; const a = at(s, p, abs); where[p.i] = a; if (a && a.v != null) on.set(a.v, (on.get(a.v) || 0) + 1) }
  const bus = (i, v, n, hop = 0) => {
    const q0 = pr(v[0], v[1]); if (q0[2] < .2) return; const u = dpr / q0[3], l = n ? Math.max(.17, (22 + Math.sqrt(n) * 1.5) * u) : Math.max(.075, 8.5 * u), w = l * (n ? .36 : .4), h = l * (n ? .40 : .42), tram = N.trips[i].kind;
    B.push(v[0], hAt(v[0], v[1]) + hop * l, -v[1], v[2], l, w, h, n ? 1 : .4, ...(tram ? n ? HEX.tram : HEX.tram0 : n ? HEX.bus : HEX.bus0), 1); G.cars.push([i, q0[0], q0[1], n]);
    if (night > .05) { const q = pr(v[0], v[1], h * .5); GL.push(q[0], q[1], q[3] * l * (n ? 3.4 : 2.6), q[3] * l * (n ? 2.6 : 2.2), 7, 0, .5, 0, 1, .80, .42, (n ? .55 : .30) * night) }
  };
  G.cars = []; const beat = Math.max(0, Math.sin(clock * 4.2)) ** 2 * .22;
  N.trips.forEach((tr, i) => { if (!N.on[i] || tr.dep[0] > abs || tr.arr[tr.arr.length - 1] + 5400 < abs || hold && hold.trip == i) return; const v = vehAt(i, abs); if (v && v[0] > -12 && v[0] < 22 && v[1] > -10 && v[1] < 12) bus(i, v, on.get(i) || 0) });
  G.hot = null; const hot = hold || (atEnd && s.worst && s.worst.n >= 4 ? s.worst : null);
  if (hot) { const p = N.pats[N.trips[hot.trip].pat], v = hold && G.mode == 'hold' ? vehAt(hot.trip, abs) : along(shapeOf(p.s), p.d[hot.k] / 1000); if (v) { bus(hot.trip, v, Math.max(8, on.get(hot.trip) || 0), G.mode == 'hold' ? 0 : beat); const q = pr(v[0], v[1], .05); G.hot = [q[0], q[1], hot] } }
  if (B.length) { gl.bindBuffer(gl.ARRAY_BUFFER, cb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, new Float32Array(B.slice(0, 3600))); use(P.box); U({ ...cm, uBus: 1, uSz: 1 }); gl.bindVertexArray(hb); gl.drawArraysInstanced(gl.TRIANGLES, 0, 30, Math.min(300, B.length / 12)) }

  // 版画の仕上げ
  gl.disable(gl.DEPTH_TEST); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); use(P.post); bindT(0, fb.c); bindT(1, fb.d); U({ ...cm, uS: 0, uD: 1, uR: [W, H], uPx: [1.15 / fb.w, 1.15 / fb.h], uMist: ss(.55, 1, cam.q) * (W < H ? .62 : 1), uHor: cam.hor }); gl.bindVertexArray(P.pq); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

  // 出発地のわらじと、人
  const tone = mix3([1, 1, 1], [.80, .84, 1.02], night * .8), put = (x, y, z, cx, cy, r = 0, al = 1, tn = tone, piv = .02) => S.push(x, y, z, z, cx, cy, piv, r, ...tn, al), mp = pr(...G.me), gp = pr(...G.go), gs = cl(.62 * gp[3], 44 * dpr, 120 * dpr), ms = cl(.34 * mp[3], 38 * dpr, 84 * dpr), fs = f => cl(.30 * f, (W / dpr < 700 ? 17 : 23) * dpr, 40 * dpr), md = G.drag == 'me' ? 1.25 : 1;
  if (mp[2] > .1) { GL.push(mp[0], mp[1] + ms * .3, ms * 2.2, ms * 1.6, 7, 0, .5, 0, 1, .86, .60, .22 + .2 * night); put(mp[0], mp[1] + (md - 1) * ms * .8, ms * md, 6, 2, 0, G.bad && G.drag == 'me' ? .45 : 1, [1, 1, 1], .3) }
  const seenPole = []; // 近い停留所は1本にまとめる
  // 停留所の柱：乗りかえる所に立つ。バスと電車の話だと分かるように
  for (const k of hold ? [N.pats[N.trips[hold.trip].pat].st[hold.k]] : polesOf(s)) { const q = pr(...stopAt(k)), f = fs(q[3]); if (q[2] < .1 || seenPole.some(v => Math.hypot(v[0] - q[0], v[1] - q[1]) < f * 1.5)) continue; seenPole.push(q); const z = hold ? f * 2.6 : f * 1.75; put(q[0] - (hold ? f * 2.2 : 0), q[1] - (hold ? f * 1.9 : f * .1), z, 6, 3) }
  const missed = new Map, dream = intr && G.intro < 3.6; // 乗りそこねた人のいる停留所：[x, y, 人数, 電車か]
  if (intr) {
    const big = cl(.21 * mp[3], 30 * dpr, 150 * dpr), b = ss(3.9, 5.0, G.intro), n = b <= 0 ? 1 : Math.min(100, Math.ceil(2 ** (b * 6.65))), f = fs(mp[3]), A = [];
    for (let i = 0; i < n; i++) { const r = i ? Math.sqrt(i) * f * .42 : 0, a = i * 2.39996; A.push([mp[0] + Math.cos(a) * r, mp[1] + Math.sin(a) * r * .46, i ? f : mix(big, f, b)]) } A.sort((a, b) => b[1] - a[1]).forEach(q => put(q[0], q[1], q[2], 4, G.kind * 2 + (q[2] > 46 * dpr ? 0 : 6)));
    if (dream) { // わが家を思いうかべる → その家が、行き先へ飛んでいく
      const z0 = cl(big * 1.25, 84 * dpr, 150 * dpr), v = ease(cl((G.intro - 1.5) / 2.0)), al = ss(.15, .6, G.intro), top = mp[1] + big * 1.02; if (G.intro < 1.7) G.dream = [cl(mp[0] + z0 * .12, z0 * .5, W - z0 * .5), top, z0, al * (1 - ss(1.45, 1.7, G.intro)), 0];
      const p = pr(mix(G.me[0], G.go[0], v), mix(G.me[1], G.go[1], v)), ar = Math.sin(v * 3.1416) * H * .10; G.fly = v > 0 ? [p[0], p[1] + ar + 12 * dpr * (1 - v), mix(z0 * .56, gs, v)] : null
    } else G.dream = G.fly = null;
    const u = ease(cl((G.intro - 1.5) / 2.0)); if (u > 0) for (let i = 0; i <= 46 * u; i++) { const q = i / 46, p = pr(mix(G.me[0], G.go[0], q), mix(G.me[1], G.go[1], q)), ar = Math.sin(q * 3.1416) * H * .10, al = cl(1 - (G.intro - 4.2)); if (p[2] > 0) { GL.push(p[0], p[1] + ar + 10 * dpr, 15 * dpr, 15 * dpr, 7, 0, .5, 0, 1, .93, .70, .95 * al); S.push(p[0], p[1] + ar + 7.6 * dpr, 4.8 * dpr, 4.8 * dpr, 7, 1, 0, 0, 1, .97, .86, al) } }
  } else if (!still) {
    const A = [], wait = {}, late = hold ? p => chasing(hold, p, abs) : p => p.red != null && abs >= p.red;
    for (const p of s.show) {
      const a = where[p.i]; if (!a || a.v != null) continue; const q = pr(a.x, a.y); if (q[2] < .1) continue; const f = fs(q[3]), red = late(p); let x = q[0], y = q[1] - (hold ? f * 2.1 : 0), pose;
      if (hold && red) { const n = wait.L = (wait.L ?? -1) + 1, r = Math.sqrt(n + .3) * f * .42, an = n * 2.39996; const dx = cl((W - q[0]) / f - 3.2, .4, 4.4); x += f * dx + Math.cos(an) * r; y += f * (.2 - (4.4 - dx) * .62) + Math.sin(an) * r * .46; pose = (clock * 7 + p.ph) % 4 | 0 }
      else if (a.wait) { const n = wait[a.key] = (wait[a.key] ?? -1) + 1, r = Math.sqrt(n + .3) * f * .42, an = n * 2.39996; x += Math.cos(an) * r; y += Math.sin(an) * r * .46; pose = red && !hold ? 5 : 4; if (red && !hold) { const g = p.seg.find(g => g[0] == 2 && g[1] == p.red), e = missed.get(a.key) || missed.set(a.key, [q[0], q[1], 0, g && N.trips[g[4]].kind]).get(a.key); e[2]++ } } else { x += Math.cos(p.a) * p.r * f * .6; y += Math.sin(p.a) * p.r * f * .3; pose = (clock * (G.kind == 0 ? 11 : G.kind == 1 ? 7.5 : 5) + p.ph) % 4 | 0 }
      if (hold) { // 間にあった人は、走ってきて、はねて、白い列に入る
        const to = [(x - q[0]) / f, (y - q[1]) / f], c = hold.pos.get(p.id) || hold.pos.set(p.id, to).get(p.id), k = 1 - Math.exp(-lastDt * 5); if (hold.red.get(p.id) && !red) hold.hop.set(p.id, clock); hold.red.set(p.id, red); c[0] += (to[0] - c[0]) * k; c[1] += (to[1] - c[1]) * k; x = q[0] + c[0] * f; y = q[1] + c[1] * f + Math.sin(cl((clock - (hold.hop.get(p.id) ?? -9)) / .45) * 3.1416) * f * .6
      } A.push([x, y, f, pose, red])
    }
    if (atEnd) for (const [k, n] of leftAt(s)) { // 終わりの絵：取り残された所に、赤い人を残す
      const q = pr(...stopAt(k)), f = fs(q[3]) * 1.12, c = Math.round(n / 4); if (q[2] < .1) continue; for (let i = 0; i < c; i++) { const r = Math.sqrt(i + .3) * f * .62, a = i * 2.39996; A.push([q[0] + Math.cos(a) * r, q[1] + Math.sin(a) * r * .46, f, 5, 1]) } if (c) { GL.push(q[0], q[1] + f * 1.2, f * 6, f * 4.4, 7, 0, .5, 0, 1, .84, .55, .16 + .16 * night); missed.set(k, [q[0], q[1], c, s.worst && s.worst.stop == k ? N.trips[s.worst.trip].kind : 0]) }
    }
    A.sort((a, b) => b[1] - a[1]).forEach(q => { put(q[0], q[1], q[2], q[3], 6 + G.kind * 2 + (q[4] ? 1 : 0)); })
    // ふきだし：乗るはずだったバス・電車が、行ってしまった
    for (const [k, [x, y, n, tram]] of missed) { if (n < 3) continue; const main = atEnd && s.worst && s.worst.stop == k, z = (main ? 104 : 78) * dpr * (W / dpr < 700 ? .84 : 1), f = fs(90), c = (clock * .42 + k * .37) % 1, by = y + f * (.95 + Math.sqrt(n) * (atEnd ? .30 : .19)) - z * .06, bx = cl(x, z * .5, W - z * .5); bubs.push([bx, by, z, c, tram]); if (main && G.hot && !hold) G.hot = [bx, by + z * .52, G.hot[2]] }
  }
  // 待たせた分（1つぶ＝1分）。一番上にかく
  const onTop = (x, y, z, cx, cy, al = 1, r = 0) => S.push(x, y, z, z, cx, cy, .5, r, 1, 1, 1, al); G.over = []; if (G.dots && cam) { const q = pr(...G.dots.at), n = G.dots.n, r = 13 * dpr; for (let i = 0; i < n; i++) { const x = q[0] + (i % 5 - Math.min(n, 5) / 2 + .5) * r * 1.5, y = q[1] + 84 * dpr + (i / 5 | 0) * r * 1.5; G.over.push([x, y, r]) } }
  // 行き先の家
  if (!dream) G.dream = G.fly = null; const gd = G.drag == 'go' ? 1.22 : 1, gb = G.bad && G.drag == 'go' ? .25 : 1; if (gp[2] > .1 && !dream) { GL.push(gp[0], gp[1] + gs * .6, gs * (3.0 + .1 * Math.sin(clock * 2)) * gd, gs * 2.6 * gd, 7, 0, .5, 0, 1, .80, .42, (.5 + .4 * night) * gb); put(gp[0], gp[1] + (gd - 1) * gs * .8, gs * gd, 6, 1, gd > 1 ? Math.sin(clock * 5) * .06 : 0, gb < 1 ? .5 : 1) }

  // 空にのぼる灯り：着いた時刻の所に、群れて浮かぶ。人ごとに1段
  const hy = Math.min(cam.hor, .70) * H, top = H - hy, rows = [0, 1, 2].filter(k => G.stories[k] && (k == G.kind || G.done[k] && !still)), R = rows.length, hh = top * (R == 1 ? .74 : .86 / R), go1 = 1 - Math.exp(-lastDt * 5);
  if (cam.q > .02 || full) rows.forEach((k, j) => {
    const q = G.stories[k], yc = R == 1 ? hy + top * .43 : hy + top * (.10 + (R - 1 - j + .5) * .86 / R), { pos, sp } = swarm(q, hh, R), M = lampAt[k];
    if (R > 1) { const z = Math.min(hh * .8, 74 * dpr), x = Math.max(z * .46, W * .036); S.push(x, yc - z * .5, z, z, 4, k * 2, .02, 0, 1, 1, 1, 1); GL.push(x, yc, z * 1.7, z * 1.7, 7, 0, .5, 0, 1, .85, .55, .20) }
    for (const p of q.show) {
      const o = pos.get(p.id); if (!o) { M.delete(p.id); continue } if (k == G.kind && !full && abs < p.end) { M.delete(p.id); continue } const u = k == G.kind && !full ? ease(cl((abs - p.end) / 620)) : 1, tx = o[0], ty = yc + o[1]; let c = M.get(p.id); if (!c) M.set(p.id, c = [tx, ty]); c[0] += (tx - c[0]) * go1; c[1] += (ty - c[1]) * go1;
      const x = c[0] + Math.sin(clock * .7 + p.id * 1.7) * sp * .05, y = c[1] - sp * .5 + Math.sin(clock * 1.1 + p.id) * sp * .07, px = mix(gp[0], x, u) + Math.sin(u * 6 + p.id) * 14 * dpr * (1 - u), py = mix(gp[1] + gs * .8, y, u ** .8), z = sp * 1.1, red = p.red != null || hold && k == G.kind && chasing(hold, p, abs);
      S.push(px, py, z, z, red ? 7 : 6, 0, 0, Math.sin(clock + p.id) * .07, 1, 1, 1, 1); GL.push(px, py + z * .5, z * 2.4, z * 2.4, 7, 0, .5, 0, 1, red ? .36 : .74, red ? .2 : .36, .12 + .20 * night)
    }
  });
  if (G.dream && G.intro < 1.7) { const [x, y, z, al] = G.dream; onTop(x, y + z * .42, z, 7, 3, al); onTop(x, y + z * .48, z * .52, 6, 1, al) } if (G.fly) { const [x, y, z] = G.fly; GL.push(x, y + z * .5, z * 2.6, z * 2.4, 7, 0, .5, 0, 1, .82, .46, .55); onTop(x, y + z * .5, z, 6, 1) }
  for (const [x, y, z, c, tram] of bubs) { const u = ease(cl(c / .8)), al = c < .72 ? 1 : cl((1 - c) / .2); onTop(x, y + z * .5, z, 7, 3); onTop(x + mix(-.16, .15, u) * z, y + z * .56, z * .56, tram ? 7 : 6, 4, al) }
  if (G.over.length) { const [x, y, r] = G.over[0], z = r * 3.6, X = x - r * 2.9, Y = y + r * .2; GL.push(X, Y, z * 2, z * 2, 7, 0, .5, 0, 1, .86, .55, .4); onTop(X, Y, z, 6, 5); onTop(X, Y, z, 7, 5, 1, hold && G.mode == 'hold' ? -(hold.h % 1) * 6.283 : 0) }
  for (const [x, y, r] of G.over) { GL.push(x, y, r * 3, r * 3, 7, 0, .5, 0, 1, .8, .4, .6); S.push(x, y, r * 1.35, r * 1.35, 7, 1, .5, 0, .10, .13, .19, 1); S.push(x, y, r, r, 7, 1, .5, 0, 1, .80, .36, 1) }
  // 手：ここにさわれる
  if (G.hint) { const [x, y, drag] = G.hint, c = (clock * .55) % 1, z = 58 * dpr, dx = drag ? Math.sin(c * 6.283) * 34 * dpr : 0, dn = drag ? 0 : Math.max(0, Math.sin(c * 6.283)) * 12 * dpr, al = ss(0, .6, G.idle - 1.2); GL.push(x + dx, y, z * (1 + dn / 12 / dpr), z * (1 + dn / 12 / dpr), 7, 0, .5, 0, 1, .95, .8, .5 * al); S.push(x + dx + z * .11, y - z * .89 - 12 * dpr + dn, z, z, 7, 2, 0, 0, 1, 1, 1, al) }
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); const dr = (b, v, A, Pg, mx) => { if (!A.length) return; const n = Math.min(A.length / 12, mx); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, new Float32Array(A.slice(0, n * 12))); use(Pg); bindT(0, aT); U({ uR: [W, H], uG: [AC, AR], uA: 0 }); gl.bindVertexArray(v); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n) };
  dr(glB, glV, GL, P.glow, 1200); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); dr(sprB, sprV, S, P.spr, 1600); gl.disable(gl.BLEND); G.at = { me: [mp[0], mp[1] + ms * .25, ms], go: [gp[0], gp[1] + gs * .5, gs] }
}
// 待たせている便を、まだ追いかけている人か（もとは乗りそこねた人。停留所に着くまでは赤いまま）
function chasing(h, p, abs) { const b = h.base.people[p.i]; if (b.red == null || !b.seg.some(g => g[0] == 2 && g[1] == b.red && g[4] == h.trip)) return false; const i = p.seg.findIndex(g => g[0] == 3 && g[3] == h.trip); if (i < 0) return true; const w = p.seg[i - 1]; return abs < (w && w[0] == 1 ? w[1] : p.seg[i][1]) }
// 乗りかえや乗り始めに使う停留所（16人以上が使う所）
function polesOf(s) { if (s.poles) return s.poles; const c = new Map; for (const p of s.people) for (const g of p.seg) if (g[0] == 3) { const k = N.pats[N.trips[g[3]].pat].st[g[4]]; c.set(k, (c.get(k) || 0) + 1) } return s.poles = [...c].filter(v => v[1] >= 16).map(v => v[0]) }
// 停留所ごとの、取り残された人の数（あとで次のバスに乗れた人もふくむ）
function leftAt(s) { if (s.left) return s.left; const c = new Map; for (const p of s.people) if (p.red != null && p.end < 1e9) { const g = p.seg.find(g => g[0] == 2 && g[1] == p.red); if (g && g[3] >= 0) c.set(g[3], (c.get(g[3]) || 0) + 1) } return s.left = c }
