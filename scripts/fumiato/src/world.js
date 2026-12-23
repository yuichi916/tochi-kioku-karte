// 動かないもの：標高、海岸線、ふだんの路線、家
const E = [-15, -12.6, 32, 18.4], GW = 1024, GH = 672, EX = 1.9, hgt = new Float32Array(GW * GH), ok = new Uint8Array(GW * GH);
const inflate = async b => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
const hAt = (x, y) => { const u = cl((x - E[0]) / (E[2] - E[0]) * GW - .5, 0, GW - 1.01), v = cl((y - E[1]) / (E[3] - E[1]) * GH - .5, 0, GH - 1.01), a = u | 0, b = v | 0, fx = u - a, fy = v - b, q = b * GW + a; return mix(mix(hgt[q], hgt[q + 1], fx), mix(hgt[q + GW], hgt[q + GW + 1], fx), fy) * EX * .001 };
let hT, mT, aT, lv, ln, sv, sn, bv, bv2, hb, cb, sprB, sprV, glB, glV, nb = 0, nb2 = 0, HX, HY, HA, hbuf, hbuf2;
const cube = [], house = [];
{
  const q = (a, b, c, d, n) => { for (const p of [a, b, c, a, c, d]) cube.push(...p, ...n) }, x = .5, z = .5;
  q([-x, 0, z], [x, 0, z], [x, 1, z], [-x, 1, z], [0, 0, 1]); q([x, 0, -z], [-x, 0, -z], [-x, 1, -z], [x, 1, -z], [0, 0, -1]); q([x, 0, z], [x, 0, -z], [x, 1, -z], [x, 1, z], [1, 0, 0]); q([-x, 0, -z], [-x, 0, z], [-x, 1, z], [-x, 1, -z], [-1, 0, 0]); q([-x, 1, z], [x, 1, z], [x, 1, -z], [-x, 1, -z], [0, 1, 0])
}
{
  const x = .5, z = .5, w = .56, r = 1.05, o = .64, q = (p, n) => { for (const v of p) house.push(...v, ...n) }, f = (a, b, c, d, n) => q([a, b, c, a, c, d], n);
  f([-x, 0, z], [x, 0, z], [x, w, z], [-x, w, z], [0, 0, 1]); f([x, 0, -z], [-x, 0, -z], [-x, w, -z], [x, w, -z], [0, 0, -1]); f([x, 0, z], [x, 0, -z], [x, w, -z], [x, w, z], [1, 0, 0]); f([-x, 0, -z], [-x, 0, z], [-x, w, z], [-x, w, -z], [-1, 0, 0]);
  q([[x, w, z], [x, w, -z], [x, r, 0]], [1, 0, 0]); q([[-x, w, -z], [-x, w, z], [-x, r, 0]], [-1, 0, 0]); f([-o, w - .06, o], [o, w - .06, o], [o, r, 0], [-o, r, 0], [0, .74, .67]); f([o, w - .06, -o], [-o, w - .06, -o], [-o, r, 0], [o, r, 0], [0, .74, -.67])
}
const inst = b => [['i0', b, 4, 48, 0, 1], ['i1', b, 4, 48, 16, 1], ['i2', b, 4, 48, 32, 1]];

// 赤＝陸、緑＝岸からのぼかし、青＝ふだんの路線。高知市まわりは国土数値情報の海岸線、その外は標高のある所
function landMask(coast) {
  const MW = small ? 2048 : 4096, MH = Math.round(MW * (E[3] - E[1]) / (E[2] - E[0])), mk = (w = MW, h = MH) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c }, mx = x => (x - E[0]) / (E[2] - E[0]) * MW, my = y => (y - E[1]) / (E[3] - E[1]) * MH;
  const a = mk(), g = a.getContext('2d'), s = mk(GW, GH), sg = s.getContext('2d'), id = sg.createImageData(GW, GH); for (let i = 0; i < GW * GH; i++) { id.data[i * 4] = id.data[i * 4 + 1] = id.data[i * 4 + 2] = 255; id.data[i * 4 + 3] = ok[i] * 255 } sg.putImageData(id, 0, 0); g.fillStyle = '#000'; g.fillRect(0, 0, MW, MH); g.drawImage(s, 0, 0, MW, MH);
  const bb = coast.bb.map(v => v / 1000), rx = mx(bb[0]), ry = my(bb[1]), rw = mx(bb[2]) - rx, rh = my(bb[3]) - ry; g.save(); g.beginPath(); g.rect(rx, ry, rw, rh); g.clip(); g.fillStyle = '#000'; g.fillRect(rx, ry, rw, rh); g.fillStyle = '#fff'; g.beginPath();
  for (const L of coast.land) { for (let i = 0; i < L.length; i += 2) i ? g.lineTo(mx(L[i] / 1000), my(L[i + 1] / 1000)) : g.moveTo(mx(L[0] / 1000), my(L[1] / 1000)); g.closePath() } g.fill(); g.restore();
  const b = mk(), bg = b.getContext('2d'); bg.filter = `blur(${MW / 4096 * 22}px)`; bg.drawImage(a, 0, 0);
  const t = mk(), tg = t.getContext('2d'); tg.strokeStyle = '#fff'; tg.lineWidth = MW / 4096 * 3.2; tg.lineJoin = 'round'; N.net.shapes.forEach((_, i) => { tg.beginPath(); shapeOf(i).p.forEach((p, j) => j ? tg.lineTo(mx(p[0]), my(p[1])) : tg.moveTo(mx(p[0]), my(p[1]))); tg.stroke() });
  const o = mk(), og = o.getContext('2d'); og.globalCompositeOperation = 'lighter'; for (const [c, col] of [[a, '#f00'], [b, '#0f0'], [t, '#00f']]) { const q = mk(), qg = q.getContext('2d'); qg.fillStyle = '#000'; qg.fillRect(0, 0, MW, MH); qg.drawImage(c, 0, 0); qg.globalCompositeOperation = 'multiply'; qg.fillStyle = col; qg.fillRect(0, 0, MW, MH); og.drawImage(q, 0, 0) }
  const m = tex(0, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, o); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); const an = gl.getExtension('EXT_texture_filter_anisotropic'); if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, 8); return m
}

// 家は、踏みあとから120m以内と、その手前（カメラの側）には置かない。行き先が変わるたびに置き直す
const CX = -3, CY = -9.4, CS = .06, CW = 320, CH = 300, grid = (x, y) => { const i = (x - CX) / CS | 0, j = (y - CY) / CS | 0; return i < 0 || j < 0 || i >= CW || j >= CH ? -1 : j * CW + i };
const edge = (x, y) => { const [x0, y0, x1, y1] = Core.BOX, d = Math.min(x - x0 / 1000, x1 / 1000 - x, y1 / 1000 - y) + .35 * Math.sin(x * 2.1 + y * 3.3); return ss(-.1, 2.4, d) }; // データの端で、家がすっぱり切れないようにまばらにする
function placeHouses(list, az) {
  const base = new Uint8Array(CW * CH), near = new Uint8Array(CW * CH), front = new Uint8Array(CW * CH); for (const s of list) for (const q of wearOf(s).A) { const i = grid(q[1], q[2]); if (i >= 0) base[i] = 1 }
  for (const s of list) if (s.worst) { const [x, y] = stopAt(s.worst.stop); for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) if (i * i + j * j < 18) { const c = grid(x + i * CS, y + j * CS); if (c >= 0) base[c] = 1 } } // 取り残された人がすわる所をあける
  const of = []; for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) if (i * i + j * j < 6) of.push([i, j, near]); const ca = Math.cos(az), sa = Math.sin(az), seen = new Set; for (let d = -.06; d <= .42; d += .05) for (const w of [-.09, -.03, .03, .09]) { const i = Math.round((-ca * d - sa * w) / CS), j = Math.round((-sa * d + ca * w) / CS), k = i + '_' + j; if (!seen.has(k)) { seen.add(k); of.push([i, j, front]) } }
  for (let j = 8; j < CH - 8; j++) for (let i = 8; i < CW - 8; i++) if (base[j * CW + i]) for (const [a, b, m] of of) m[(j + b) * CW + i + a] = 1;
  const A = [], B = [], s1 = new Set, s2 = new Set, roofs = ['#6d8292', '#62778a', '#7a8d98', '#5b7084', '#a2745c', '#748a8c'].map(hex); seed = 5;
  for (let i = 0; i < HX.length; i += small ? 2 : 1) {
    const x = HX[i] / 1000, y = HY[i] / 1000, s = .82 + rnd() * .5, c = Math.floor(x / .155) * 1000 + Math.floor(y / .155), g = grid(x, y), t = [rnd(), rnd(), rnd(), rnd()]; if (s1.has(c) || g >= 0 && near[g] || t[3] < .12 + .88 * (1 - edge(x, y))) continue; s1.add(c);
    const c2 = Math.floor(x / .30) * 1000 + Math.floor(y / .30), far = s2.has(c2) || g >= 0 && front[g]; if (!far) s2.add(c2);
    (far ? B : A).push(x, hAt(x, y) - .004, -y, HA[i] * Math.PI / 180 + (t[0] < .2 ? 1.57 : 0), .102 * s, .076 * s, .066 * (s + t[1] * .4), t[2] * 50, ...roofs[t[1] * 6 | 0], 1)
  }
  for (const [b, v] of [[hbuf, A], [hbuf2, B]]) { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.DYNAMIC_DRAW) } nb = A.length / 12; nb2 = B.length / 12
}
async function setupWorld(data) {
  const o = await inflate(data.dem), n = GW * GH; for (let j = 0; j < GH; j++) { let v = 0; for (let i = 0; i < GW; i++) { const q = j * GW + i; v += (o[q] | o[q + n] << 8) << 16 >> 16; if (v >= 0) { hgt[q] = v / 5; ok[q] = 1 } } }
  const hs = await inflate(data.houses), H16 = new Int16Array(hs.buffer), c = H16.length / 3; HX = H16.subarray(0, c); HY = H16.subarray(c, 2 * c); HA = H16.subarray(2 * c);
  gl.getExtension('OES_texture_float_linear'); const hd = new Float32Array(n * 2); for (let i = 0; i < n; i++) { hd[i * 2] = hgt[i]; hd[i * 2 + 1] = ok[i] } hT = tex(GW, GH, gl.RG16F, gl.RG, gl.FLOAT, hd); mT = landMask(data.coast); aT = atlas();
  wt = tex(WS, WS, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, null); wf = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, wf); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, wt, 0);
  { const nx = small ? 384 : 820, ny = small ? 256 : 540, v = new Float32Array((nx + 1) * (ny + 1) * 2), ix = new Uint32Array(nx * ny * 6); let q = 0; for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { v[q++] = i / nx; v[q++] = j / ny } q = 0; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i; ix.set([a, a + 1, a + nx + 1, a + 1, a + nx + 2, a + nx + 1], q); q += 6 } ln = q; gl.bindVertexArray(null); lv = vao(P.land, [['a', buf(v), 2, 0, 0]], buf(ix, gl.ELEMENT_ARRAY_BUFFER)) }
  { const R = 110, A = 96, v = [], ix = []; for (let j = 0; j <= R; j++) { const r = .05 * (170 / .05) ** (j / R); for (let i = 0; i <= A; i++) v.push(Math.cos(i / A * 6.28319) * r, Math.sin(i / A * 6.28319) * r) } for (let j = 0; j < R; j++) for (let i = 0; i < A; i++) { const a = j * (A + 1) + i; ix.push(a, a + 1, a + A + 1, a + 1, a + A + 2, a + A + 1) } sn = ix.length; gl.bindVertexArray(null); sv = vao(P.sea, [['a', buf(new Float32Array(v)), 2, 0, 0]], buf(new Uint32Array(ix), gl.ELEMENT_ARRAY_BUFFER)) }
  const D = gl.DYNAMIC_DRAW, A = gl.ARRAY_BUFFER, hm = buf(new Float32Array(house)), cm = buf(new Float32Array(cube)), shape = m => [['a', m, 3, 24, 0], ['n', m, 3, 24, 12]]; hbuf = gl.createBuffer(); hbuf2 = gl.createBuffer(); cb = buf(new Float32Array(300 * 12), A, D); sprB = buf(new Float32Array(1600 * 12), A, D); glB = buf(new Float32Array(1200 * 12), A, D);
  bv = vao(P.box, [...shape(hm), ...inst(hbuf)]); bv2 = vao(P.box, [...shape(hm), ...inst(hbuf2)]); hb = vao(P.box, [...shape(cm), ...inst(cb)]); sprV = vao(P.spr, [['a', qb, 2, 0, 0], ...inst(sprB)]); glV = vao(P.glow, [['a', qb, 2, 0, 0], ...inst(glB)]); P.q = vao(P.sky, [['a', qb, 2, 0, 0]]); P.pq = vao(P.post, [['a', qb, 2, 0, 0]])
}
