// 見慣れた2Dの地図。国土地理院の淡色地図の上に、同じ canvas で絵を重ねる。ここでの長さは km（core.js と同じ原点）
const el = i => document.getElementById(i), mix = (a, b, u) => a + (b - a) * u, cl = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), ss = (a, b, x) => { const u = Math.max(0, Math.min(1, (x - a) / (b - a || 1))); return u * u * (3 - 2 * u) }, ease = u => u < .5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2;
let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const cv = el('c'), g = cv.getContext('2d'), box = el('map'); let W = 1, H = 1, dpr = 1;
const merc = ([x, y]) => { const lon = 133.5 + x * 1000 / Core.KX, lat = 33.55 + y * 1000 / Core.KY; return [(lon + 180) / 360, (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2] };
const back = ([u, v]) => [(u * 360 - 180 - 133.5) * Core.KX / 1000, (Math.atan(Math.sinh(Math.PI * (1 - 2 * v))) * 180 / Math.PI - 33.55) * Core.KY / 1000];
const C0 = merc([0, 0]), cam = { x: C0[0], y: C0[1], z: 12 }; let go = null, dirty = true;
const size = () => 256 * 2 ** cam.z, pr = p => { const m = merc(p), s = size(); return [W / 2 + (m[0] - cam.x) * s, H / 2 + (m[1] - cam.y) * s] }, un = (x, y) => { const s = size(); return back([cam.x + (x - W / 2) / s, cam.y + (y - H / 2) / s]) };
function resize() { const r = box.getBoundingClientRect(); dpr = Math.min(2, devicePixelRatio || 1); W = r.width; H = r.height; cv.width = W * dpr; cv.height = H * dpr; dirty = true }
// ---- 地図の絵。とれない時は、下にしいた海岸線と道が見える
const tiles = new Map; let tileOk = 0, tileBad = 0;
function tile(z, x, y, quiet) { const k = z + '/' + x + '/' + y; let t = tiles.get(k); if (!t) { if (quiet) return {}; t = new Image; t.onload = () => { t.ok = performance.now(); tileOk++; dirty = true }; t.onerror = () => { t.bad = 1; tileBad++ }; t.src = `https://cyberjapandata.gsi.go.jp/xyz/pale/${k}.png`; tiles.set(k, t); if (tiles.size > 420) tiles.delete(tiles.keys().next().value) } return t }
let under = null; // 海岸線と道（km）
function base(coast, roads) {
  const land = new Path2D, way = new Path2D; for (const L of coast.land) { for (let i = 0; i < L.length; i += 2) i ? land.lineTo(L[i] / 1000, -L[i + 1] / 1000) : land.moveTo(L[0] / 1000, -L[1] / 1000); land.closePath() }
  for (let e = 0; e < roads.A.length; e++) { const a = roads.A[e], b = roads.B[e]; way.moveTo(roads.X[a] / 1000, -roads.Y[a] / 1000); for (let m = roads.mid[e]; m < roads.mid[e + 1]; m++) way.lineTo(roads.M[m * 2] / 1000, -roads.M[m * 2 + 1] / 1000); way.lineTo(roads.X[b] / 1000, -roads.Y[b] / 1000) } under = { land, way }
}
const level = z => cl(Math.round(z + (dpr > 1.4 ? .8 : .1)), 6, 17);
// 飛んでいるあいだは、とちゅうの大きさの絵はたのまない。行き先の絵だけを先にたのむ（国土地理院のサーバーに、むだな負担をかけない）
function fetchFor(c) { const tz = level(c.z), n = 2 ** tz, s = 256 * 2 ** c.z / n; for (let y = Math.floor(c.y * n - H / 2 / s); y < c.y * n + H / 2 / s; y++) for (let x = Math.floor(c.x * n - W / 2 / s); x < c.x * n + W / 2 / s; x++) tile(tz, x, y) }
function drawBase(pale = .46) { // pale：地図をうすくする強さ
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = '#dbe8ef'; g.fillRect(0, 0, W, H); const o = pr([0, 0]), q = pr([1, 1]), kx = q[0] - o[0], ky = o[1] - q[1];
  if (under && tileOk < 6) { g.save(); g.translate(...o); g.scale(kx, ky); g.fillStyle = '#f6f5f0'; g.fill(under.land, 'evenodd'); g.strokeStyle = '#d5d9da'; g.lineWidth = 1 / kx; g.stroke(under.way); g.restore() }
  const tz = level(cam.z), n = 2 ** tz, s = size() / n, x0 = cam.x * n - W / 2 / s, y0 = cam.y * n - H / 2 / s; let busy = false;
  for (let y = Math.floor(y0); y * s < (y0 * s + H); y++) for (let x = Math.floor(x0); x * s < (x0 * s + W); x++) {
    const t = tile(tz, x, y, go), px = (x - x0) * s, py = (y - y0) * s; let d = 1, ok = t.ok; if (!ok) for (; d < 5; d++) { const u = tiles.get((tz - d) + '/' + (x >> d) + '/' + (y >> d)); if (u && u.ok) { const f = 2 ** d, w = 256 / f; g.drawImage(u, (x % f) * w, (y % f) * w, w, w, px, py, s + .6, s + .6); break } }
    if (ok) { const a = cl((performance.now() - ok) / 260); g.globalAlpha = a; g.drawImage(t, px, py, s + .6, s + .6); g.globalAlpha = 1; if (a < 1) busy = true }
  }
  // 地図の色と文字をうすくして、人と路線を目立たせる
  g.globalCompositeOperation = 'saturation'; g.globalAlpha = .5; g.fillStyle = '#888'; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.fillStyle = `rgba(255,255,255,${pale})`; g.fillRect(0, 0, W, H); if (busy) dirty = true
}
// ---- 動かす・広げる
function fly(to, t = .7) { if (t <= 0) { Object.assign(cam, to); go = null } else { go = { a: { ...cam }, b: to, u: 0, t }; fetchFor(to) } dirty = true }
function stepCam(dt) { if (!go) return; go.u = Math.min(1, go.u + dt / go.t); const u = ease(go.u); for (const k of ['x', 'y', 'z']) cam[k] = mix(go.a[k], go.b[k], u); dirty = true; if (go.u >= 1) go = null }
function frame(pts, pad, zmax = 15.5) { // 全部の点が入る見え方。pad は上・右・下・左
  let a = 1, b = 1, c = 0, d = 0; for (const p of pts) { const m = merc(p); a = Math.min(a, m[0]); c = Math.max(c, m[0]); b = Math.min(b, m[1]); d = Math.max(d, m[1]) } const w = Math.max(60, W - pad[1] - pad[3]), h = Math.max(60, H - pad[0] - pad[2]), z = cl(Math.log2(Math.min(w / Math.max(1e-7, c - a), h / Math.max(1e-7, d - b)) / 256), 10, zmax), s = 256 * 2 ** z;
  return { x: (a + c) / 2 + (pad[1] - pad[3]) / 2 / s, y: (b + d) / 2 + (pad[2] - pad[0]) / 2 / s, z }
}
function zoomAt(x, y, dz) { go = null; const s0 = size(), u = cam.x + (x - W / 2) / s0, v = cam.y + (y - H / 2) / s0; cam.z = cl(cam.z + dz, 10, 17); const s = size(); cam.x = u - (x - W / 2) / s; cam.y = v - (y - H / 2) / s; dirty = true }
let onTap = null, onHand = null, press = null; const fingers = new Map, spot = e => { const r = box.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] };
cv.onpointerdown = e => { cv.setPointerCapture(e.pointerId); fingers.set(e.pointerId, spot(e)); go = null; press = fingers.size == 1 ? { p: spot(e), t: performance.now() } : null };
cv.onpointermove = e => { const o = fingers.get(e.pointerId); if (!o) return; const n = spot(e); if (press && Math.hypot(n[0] - press.p[0], n[1] - press.p[1]) < 6) return; press = null; onHand && onHand(); if (fingers.size == 1) { const s = size(); cam.x -= (n[0] - o[0]) / s; cam.y -= (n[1] - o[1]) / s } else { const q = [...fingers].find(f => f[0] != e.pointerId)[1], d0 = Math.hypot(o[0] - q[0], o[1] - q[1]), d1 = Math.hypot(n[0] - q[0], n[1] - q[1]); zoomAt((n[0] + q[0]) / 2, (n[1] + q[1]) / 2, Math.log2(Math.max(8, d1) / Math.max(8, d0))); const s = size(); cam.x -= (n[0] - o[0]) / 2 / s; cam.y -= (n[1] - o[1]) / 2 / s } fingers.set(e.pointerId, n); dirty = true };
cv.onpointerup = e => { fingers.delete(e.pointerId); if (press && performance.now() - press.t < 450) onTap && onTap(press.p); press = null }; cv.onpointercancel = e => { fingers.delete(e.pointerId); press = null };
cv.addEventListener('wheel', e => { e.preventDefault(); onHand && onHand(); zoomAt(...spot(e), -cl(e.deltaY, -120, 120) / 260) }, { passive: false }); cv.ondblclick = e => { onHand && onHand(); fly({ ...(() => { const c = { ...cam }; zoomAt(...spot(e), 1); const b = { ...cam }; Object.assign(cam, c); return b })() }, .35) };
