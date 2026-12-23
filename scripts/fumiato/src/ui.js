// 操作は4つ：人を押す／家・わらじを動かす／太陽（月）を動かす／赤い人の乗りそこねたバスを押して待たせる
const FROM = window.FROM, T0 = FROM ? FROM.t0 : 16.3 * 3600, START = FROM || { o: Core.xy(133.5733, 33.4985), d: Core.xy(133.4868, 33.5458) }; // 2Dの地図から開いた時は、そこで見ていた場面。じかに開いた時は、夕方4時18分、桂浜 → 朝倉
const el = id => document.getElementById(id), who = el('who'), sunEl = el('sun'), goEl = el('go'), meEl = el('me'), busEl = el('bus'), dotEl = el('dots'), names = ['速く歩く人', 'ふつうに歩く人', 'つえの人'];
let worker, qid = 0, busy = null, got = [0, 0, 0], waitT = 0, used = { bus: 0, go: 0 };
const bs = names.map((n, k) => { const b = document.createElement('button'); b.setAttribute('aria-label', n + 'で出発する'); const c = document.createElement('canvas'); c.width = c.height = 256; b.append(c); b.onclick = () => choose(k); who.append(b); return b });
function drawWho() { bs.forEach((b, k) => { const g = b.firstChild.getContext('2d'); g.clearRect(0, 0, 256, 256); const on = k == G.kind && (G.mode == 'play' || G.mode == 'go'); figure(g, 0, 0, 256, k, on ? (clock * (k == 0 ? 9 : k == 1 ? 6 : 4)) % 4 | 0 : k == 0 ? 1 : 4, 0) }) }
function ui() { bs.forEach((b, k) => b.setAttribute('aria-pressed', k == G.kind)); who.classList.toggle('call', G.mode == 'end' && G.done.includes(0)); document.body.dataset.mode = G.mode; drawWho() }

// ---- 計算をたのむ。順番に1つずつ。動かしているあいだは、一番新しい場所だけを計算する
const queue = []; function ask(m) { if (FROM) m.jit = 0; if (m.tag == 'all') queue.length = 0; if (m.tag == 'live') for (let i = queue.length - 1; i >= 0; i--) if (queue[i].tag == 'live') queue.splice(i, 1); queue.push(m); next() }
function next() { if (!busy && queue.length) worker.postMessage(busy = queue.shift()) }
const askLive = () => ask({ id: ++qid, tag: 'live', live: 1, o: G.me.map(v => v * 1000), d: G.go.map(v => v * 1000), t0: T0, kinds: [G.kind] });
function askAll() { got = [0, 0, 0]; G.mode = 'wait'; waitT = 0; ask({ id: G.ask = ++qid, tag: 'all', o: G.me.map(v => v * 1000), d: G.go.map(v => v * 1000), t0: T0, kinds: [G.kind, ...[0, 1, 2].filter(k => k != G.kind)] }) }
function heard({ data: m }) {
  if (m.ready) { if (FROM) G.kind = FROM.kind; G.me = START.o.map(v => v / 1000); G.go = START.d.map(v => v / 1000); askAll(); return }
  const fresh = m.tag == 'all' || m.tag == 'rest' ? m.id == qid || m.id == G.ask : true; if (m.kind == busy.kinds[busy.kinds.length - 1]) { busy = null; next() } if (!m.r && m.tag == 'all' && m.id == G.ask && m.kind == G.kind && G.from && G.key) { G[G.key] = G.from; G.key = null; askAll(); return } if (!m.r || !fresh) return; const s = story(m.r);
  if (m.tag == 'live') { if (G.mode == 'drag') put(m.kind, s) }
  else if (m.tag == 'all') { put(m.kind, s); got[m.kind] = 1; if (G.mode != 'wait') { spanOf(); if (m.kind != G.kind) homes() } }
  else if (m.tag == 'hold' && G.hold) G.hold.res[m.id] = s
  else if (m.tag == 'rest') put(m.kind, s)
}
function put(k, s) { const o = G.stories[k]; G.stories[k] = s; if (o && o != s && !(G.hold && G.hold.base == o)) dropWear(o) }
function spanOf() { let e = 0; for (const s of G.stories) if (s) { const L = s.people.map(p => p.end).filter(v => v < 1e9).sort((a, b) => a - b); if (L.length) e = Math.max(e, L[L.length * .985 | 0] - s.t0) } G.span = cl(e * 1.07 + 240, 50 * 60, 260 * 60) }
const homes = () => placeHouses(G.stories.filter(Boolean), town().az + .12), run = () => cl(G.span / 390, 12, 30);

// ---- 場面の切りかえ
const town = (u = 1) => ({ ...(G.fit || frameOf(G.me, G.go)), u });
function fit() { const P = [[...G.me, 12], [...G.go, 12]]; for (const s of G.stories) if (s) { const A = wearOf(s).A, n = A.length; for (let i = 0; i < 40; i++) { const q = A[n * i / 40 | 0]; if (q) P.push([q[1], q[2]]) } } G.fit = fitView(P, G.me, G.go) }
function leave(first) { // 出発
  spanOf(); fit(); homes(); G.full = false; G.hold = null; G.done = [0, 0, 0]; G.mode = 'go'; G.back = G.T; if (first && !calm) { G.intro = 0; moveCam(frameOf(G.me, G.go, 0), 0); later(.5, () => moveCam(town(), 3.6)) } else { G.intro = 3.9; moveCam(town(), view ? 1.3 : 0) } ui()
}
function choose(k) { if (!G.stories[k] || G.mode == 'drag' || G.mode == 'wait') return; endHold(); if (G.mode == 'end') G.done[G.kind] = 1; G.kind = k; G.full = false; spanOf(); G.T = 0; G.mode = 'play'; moveCam(town(), .8); ui() }
function finish() { G.T = G.span; G.mode = 'end'; G.done[G.kind] = 1; G.full = true; G.idle = 0; ui() }
const timers = []; const later = (s, f) => timers.push([s, f]);

// ---- バスを待たせる：押しているあいだ待つ。1秒で1分、10分まで
function grab(trip, k, zoom) {
  if (G.hold || !G.stories[G.kind]) return; const base = G.stories[G.kind], at = clockOf(trip).dep[k] - T0, old = (holds || []).filter(h => !(h.trip == trip && h.k == k)), was = (holds || []).find(h => h.trip == trip && h.k == k), m0 = was ? was.sec / 60 : 0;
  G.hold = { trip, k, base, at: at - m0 * 60, h: m0, m: Math.min(10, m0 + 1), m0, old, ids: {}, res: {}, from: G.T, t: 0, dur: Math.abs(at - G.T) > 400 ? 1 : .35, down: true, idle: 0, pos: new Map, red: new Map, hop: new Map }; G.mode = 'back'; G.full = true; used.bus = 1;
  setHolds([...old, { trip, k, sec: G.hold.m * 60 }]); wantHold(G.hold.m); if (zoom) { const [x, y] = stopAt(N.pats[N.trips[trip].pat].st[k]), v = town(); moveCam({ ...v, x, y, L: Math.max(5, v.L), u: .1, tilt: 1 }, 1.1) } ui()
}
function wantHold(m) { const h = G.hold, n = h.ids; if (m > 10 || n[m]) return; n[m] = ++qid; ask({ id: n[m], tag: 'hold', o: G.me.map(v => v * 1000), d: G.go.map(v => v * 1000), t0: T0, kinds: [G.kind], holds: [...h.old, { trip: h.trip, k: h.k, sec: m * 60 }] }) }
function swap(s) { if (G.stories[G.kind] != s) { const o = G.stories[G.kind]; G.stories[G.kind] = s; if (o != G.hold.base) dropWear(o) } }
function drop() { // 指をはなした
  const h = G.hold; if (!h) return; h.down = false; if (G.mode == 'back') return; if (G.mode != 'hold') return; const all = [...h.old, { trip: h.trip, k: h.k, sec: h.m * 60 }], [x, y] = stopAt(N.pats[N.trips[h.trip].pat].st[h.k]);
  setHolds(all); G.dots = { at: [x, y], n: h.m, trip: h.trip, k: h.k }; const have = h.res[h.ids[h.m]]; if (have) swap(have); const rest = [0, 1, 2].filter(k => k != G.kind || !have); ask({ id: G.ask = ++qid, tag: 'rest', o: G.me.map(v => v * 1000), d: G.go.map(v => v * 1000), t0: T0, kinds: rest, holds: all });
  if (G.stories[G.kind] != h.base) dropWear(h.base); G.hold = null; G.mode = 'play'; moveCam(town(), 1.4); ui()
}
function endHold() { const h = G.hold; if (!h) return; setHolds(h.m0 ? [...h.old, { trip: h.trip, k: h.k, sec: h.m0 * 60 }] : h.old.length ? h.old : null); if (G.stories[G.kind] != h.base) { dropWear(G.stories[G.kind]); G.stories[G.kind] = h.base } G.hold = null; G.full = false }
function forget() { if (holds) setHolds(null); G.dots = null } // 待たせたバスを、もとにもどす

// ---- 1こまごと
function frame(dt) {
  clock += dt; lastDt = dt; for (let i = timers.length - 1; i >= 0; i--) if ((timers[i][0] -= dt) <= 0) timers.splice(i, 1)[0][1](); stepCam(dt); const h = G.hold; G.idle = (G.idle || 0) + dt;
  if (G.mode == 'load') return; if (G.mode == 'wait') { waitT += dt; if (got.every(Boolean) || got[G.kind] && waitT > 1.5) leave(G.first !== false), G.first = false; else if (!G.stories[G.kind] || !view) return }
  if (G.mode == 'go') { G.intro += dt; G.T = G.back * (1 - ease(cl((G.intro - 3.9) / 1.1))); if (G.intro >= INTRO) { G.T = 0; G.mode = 'play'; ui() } }
  else if (G.mode == 'play') { G.T = Math.min(G.span, G.T + dt / run() * G.span); if (G.T >= G.span) finish() }
  else if (G.mode == 'back') { h.t += dt; const u = ease(cl(h.t / h.dur)); G.T = mix(h.from, h.at + h.h * 60, u); if (u >= 1) { G.mode = h.down ? 'hold' : 'aim'; h.idle = 0; ui() } }
  else if (G.mode == 'aim') { h.idle += dt; if (h.idle > 14) { endHold(); moveCam(town(), 1.4); finish() } }
  else if (G.mode == 'hold') { h.h = Math.min(h.m, h.h + dt * .7); if (h.h >= h.m - .02 && h.m < 10 && h.res[h.ids[h.m]]) { h.m++; setHolds([...h.old, { trip: h.trip, k: h.k, sec: h.m * 60 }]) } for (let m = h.m; m <= h.m + 2; m++) wantHold(m); const s = h.res[h.ids[h.m]]; if (s) swap(s); G.T = h.at + h.h * 60 - .5; G.dots = { at: stopAt(N.pats[N.trips[h.trip].pat].st[h.k]), n: Math.min(h.m, Math.ceil(h.h)), trip: h.trip, k: h.k } }
  render(); place()
}
// さわる所を、絵の上に合わせる。手の絵も決める
function place() {
  G.hint = null; // 手の絵は、次のこまで使う
  const set = (e, x, y, r, show = 1) => { e.hidden = !show; if (show) e.style.transform = `translate(${x / dpr - r / 2}px,${innerHeight - y / dpr - r / 2}px)`, e.style.width = e.style.height = r + 'px' }, free = ['play', 'end', 'go', 'drag', 'scrub'].includes(G.mode);
  const sx = skyX(G.T), sy = Math.max(skyY(G.T), cam.hor * H + 10 * dpr); set(sunEl, sx, sy, 68, ['play', 'end', 'scrub'].includes(G.mode)); sunEl.setAttribute('aria-valuenow', Math.round(G.T / 60)); sunEl.setAttribute('aria-valuemax', Math.round(G.span / 60));
  const a = G.at; set(meEl, a.me[0], a.me[1], Math.max(52, a.me[2] / dpr), free); set(goEl, a.go[0], a.go[1], Math.max(58, a.go[2] / dpr), free); const b = G.hot; set(busEl, b ? b[0] : 0, b ? b[1] : 0, 92, !!b); const d = G.dots && !G.hold; if (d) { const q = pr(...G.dots.at); set(dotEl, q[0], q[1] + 62 * dpr, 48) } else dotEl.hidden = true;
  if (G.mode == 'aim') { G.idle = 9; G.hint = [b[0], b[1], 0] } else if (G.mode == 'end') { // 順に：乗りそこねた電車 → まだ押していない人（杖の人から） → 家
    const turn = Math.floor(clock / 5.5) % 2, left = [2, 0, 1].find(k => !G.done[k]); if (b && (!used.bus || turn == 0)) G.hint = [b[0], b[1] - 12 * dpr, 0]; else if (left != null) { const r = bs[left].getBoundingClientRect(); G.hint = [(r.right - r.width * .16) * dpr, (innerHeight - r.top - r.height * .34) * dpr, 0] } else if (!used.go) G.hint = [a.go[0], a.go[1], 1]
  }
}

// ---- さわる
const px = e => [e.clientX * dpr, H - e.clientY * dpr];
function dragPin(e, key) { // 家・わらじ
  let off; const E = e == goEl ? 'go' : 'me', to = p => { const q = pick(...p); if (!q) return; const [x0, y0, x1, y1] = Core.BOX; G[key] = [cl(q[0], x0 / 1000, x1 / 1000), cl(q[1], y0 / 1000, y1 / 1000)]; G.bad = !Core.snap(N, G[key].map(v => v * 1000)) };
  e.onpointerdown = v => { if (['drag', 'wait', 'back', 'hold'].includes(G.mode)) return; e.setPointerCapture(v.pointerId); endHold(); forget(); const p = px(v), c = pr(...G[key]); off = [p[0] - c[0], p[1] - c[1]]; G.from = [...G[key]]; G.drag = E; G.bad = false; G.mode = 'drag'; G.full = true; G.last = [...G[key]]; used[key] = 1; ui() };
  e.onpointermove = v => { if (G.drag != E) return; const p = px(v); to([p[0] - off[0], p[1] - off[1]]); if (!G.bad && Math.hypot(G[key][0] - G.last[0], G[key][1] - G.last[1]) > .06) { G.last = [...G[key]]; askLive() } };
  e.onpointerup = e.onpointercancel = () => { if (G.drag != E) return; G.drag = null; land(key) };
  e.onkeydown = v => { const d = { ArrowUp: [0, .25], ArrowDown: [0, -.25], ArrowLeft: [-.25, 0], ArrowRight: [.25, 0] }[v.key]; if (!d || ['wait', 'back', 'hold'].includes(G.mode)) return; v.preventDefault(); endHold(); forget(); const f = [Math.cos(view.az), Math.sin(view.az)]; G.from = [...G[key]]; G[key] = [G[key][0] + f[0] * d[1] + f[1] * d[0], G[key][1] + f[1] * d[1] - f[0] * d[0]]; land(key) }
}
function land(key) { // 置いた。道が遠すぎれば、もとの所へもどす
  G.key = key;   const s = Core.snap(N, G[key].map(v => v * 1000)); G.bad = false; if (!s) { G[key] = G.from; askLive(); later(.1, askAll); return } G[key] = [s.x / 1000, s.y / 1000]; askAll(); ui()
}
function setupUi() {
  dragPin(goEl, 'go'); dragPin(meEl, 'me'); let on = false;
  const seek = x => { G.T = cl((x * dpr - W * .09) / (W * .84)) * G.span; G.mode = 'scrub'; G.full = false; ui() }, free = () => ['play', 'end', 'scrub'].includes(G.mode);
  sunEl.onpointerdown = e => { if (free()) { on = true; sunEl.setPointerCapture(e.pointerId); seek(e.clientX) } }; sunEl.onpointermove = e => on && seek(e.clientX); sunEl.onpointerup = sunEl.onpointercancel = () => { if (!on) return; on = false; G.T >= G.span ? finish() : G.mode = 'play'; ui() };
  sunEl.onkeydown = e => { const d = { ArrowRight: 300, ArrowLeft: -300 }[e.key]; if (d && free()) { G.T = cl(G.T + d, 0, G.span); G.T >= G.span ? finish() : G.mode = 'scrub'; ui(); e.preventDefault() } if (e.key == ' ' && free()) { G.mode = G.mode == 'play' ? 'scrub' : 'play'; e.preventDefault() } };
  const press = e => { if (!G.hot) return; e.preventDefault(); if (G.mode == 'end') grab(G.hot[2].trip, G.hot[2].k, true); else if (G.mode == 'aim') { G.hold.down = true; G.mode = 'hold'; ui() } else if (G.mode == 'back') G.hold.down = true };
  busEl.onpointerdown = e => { busEl.setPointerCapture(e.pointerId); press(e) }; busEl.onpointerup = busEl.onpointercancel = busEl.onlostpointercapture = drop; busEl.onkeydown = e => { if ((e.key == ' ' || e.key == 'Enter') && !e.repeat) press(e) }; busEl.onkeyup = e => { if (e.key == ' ' || e.key == 'Enter') drop() };
  // 走っているバスを、じかに押して待たせる
  cv.onpointerdown = e => { if (G.mode == 'aim') { endHold(); moveCam(town(), 1.2); finish(); return } if (G.mode != 'play') return; const [x, y] = px(e); let b = null, bd = 44 * dpr; for (const [i, a, c, n] of G.cars) if (n) { const d = Math.hypot(a - x, c - y); if (d < bd) { bd = d; b = i } } if (b == null) return; const c = clockOf(b), k = c.dep.findIndex((v, q) => v >= T0 + G.T && q < c.dep.length - 1); if (k < 0) return; cv.setPointerCapture(e.pointerId); grab(b, k, false) };
  cv.onpointerup = cv.onpointercancel = cv.onlostpointercapture = drop; dotEl.onclick = () => { forget(); askAll() };
  const info = el('info'); el('i').onclick = () => info.showModal(); info.onclick = e => { if (e.target == info) info.close() }; addEventListener('resize', () => { resize(); if (G.stories[G.kind] && view) { fit(); moveCam(town(), 0) } })
}

// ---- はじまり
async function load(name) { const I = window.INLINE && window.INLINE[name]; if (I) { const b = Uint8Array.from(atob(I), c => c.charCodeAt(0)); return /json$/.test(name) ? JSON.parse(new TextDecoder().decode(b)) : b } const r = await fetch('data/' + name); if (!r.ok) throw new Error(name); return /json$/.test(name) ? r.json() : new Uint8Array(await r.arrayBuffer()) }
(async () => {
  const [net, roadsZ, delays, dem, houses, coast] = await Promise.all(['net.json', 'roads.bin', 'delays.json', 'dem.bin', 'houses.bin', 'coast.json'].map(load)), roads = await inflate(roadsZ);
  worker = new Worker(URL.createObjectURL(new Blob([el('core').textContent + el('work').textContent], { type: 'text/javascript' }))); const early = []; worker.onerror = e => { window.err = e.message }; worker.onmessage = e => early.push(e); const date = window.FROM && FROM.date; worker.postMessage({ load: { net, roads, delays, date } }); N = Core.day(Core.load(net, roads, delays, true), date);
  await setupWorld({ dem, houses, coast }); resize(); setupUi(); worker.onmessage = heard; early.forEach(heard);
  let l = performance.now(), q = 0; (function loop(n) { const dt = Math.min(.1, (n - l) / 1000); l = n; requestAnimationFrame(loop); if (!window.man) { frame(dt); if ((q += dt) > .12) { q = 0; drawWho() } if (G.mode == 'play') window.ready = 1 } })(l)
})().catch(e => { window.err = String(e && e.stack || e); console.error(e); document.body.classList.add('fail') });
