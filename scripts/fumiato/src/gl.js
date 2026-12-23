// WebGL2 の小道具と、よく使う計算
const cv = document.getElementById('gl'), gl = cv.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: true });
if (!gl) throw new Error('webgl2');
const Q = new URLSearchParams(location.search), small = innerWidth < 700 || Q.has('lite'), calm = !window.FULL && matchMedia('(prefers-reduced-motion:reduce)').matches;
const mix = (a, b, u) => a + (b - a) * u, cl = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), ss = (a, b, v) => { v = cl((v - a) / (b - a)); return v * v * (3 - 2 * v) }, ease = u => u < .5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2;
const mix3 = (a, b, u) => a.map((v, i) => mix(v, b[i], u)), hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

function prog(vs, fs) {
  const p = gl.createProgram();
  for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h) + s.slice(0, 160)); gl.attachShader(p, h) }
  gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name] = [gl.getUniformLocation(p, a.name), a.type] }
  return { p, u, a: n => gl.getAttribLocation(p, n) }
}
let cur; const use = P => { cur = P; gl.useProgram(P.p) };
const U = o => {
  for (const k in o) {
    const e = cur.u[k]; if (!e) continue; const [l, t] = e, v = o[k];
    t == gl.FLOAT ? gl.uniform1f(l, v) : t == gl.FLOAT_VEC2 ? gl.uniform2fv(l, v) : t == gl.FLOAT_VEC3 ? gl.uniform3fv(l, v) : t == gl.FLOAT_VEC4 ? gl.uniform4fv(l, v) : t == gl.FLOAT_MAT4 ? gl.uniformMatrix4fv(l, false, v) : gl.uniform1i(l, v)
  }
};
const buf = (d, t = gl.ARRAY_BUFFER, m = gl.STATIC_DRAW) => { const b = gl.createBuffer(); gl.bindBuffer(t, b); gl.bufferData(t, d, m); return b };
function tex(w, h, int, fmt, type, data, f = gl.LINEAR) {
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
  data instanceof HTMLCanvasElement ? gl.texImage2D(gl.TEXTURE_2D, 0, int, fmt, type, data) : gl.texImage2D(gl.TEXTURE_2D, 0, int, w, h, 0, fmt, type, data);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, f], [gl.TEXTURE_MAG_FILTER, f], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t
}
const bindT = (i, t) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t) };
const mul = (a, b) => { const o = new Float32Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k]; o[i * 4 + j] = s } return o };
const P = {}; for (const [k, v, f] of [['sky', 'quad', 'sky'], ['land', 'land', 'landF'], ['sea', 'sea', 'seaF'], ['box', 'box', 'boxF'], ['wear', 'wear', 'wearF'], ['post', 'quad', 'post'], ['spr', 'spr', 'sprF'], ['glow', 'spr', 'glowF']]) P[k] = prog(SH[v], SH[f]);
const vao = (P, list, idx) => {
  const v = gl.createVertexArray(); gl.bindVertexArray(v);
  for (const [n, b, s, st, of, dv] of list) { const l = P.a(n); if (l < 0) continue; gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, s, gl.FLOAT, false, st, of); if (dv) gl.vertexAttribDivisor(l, dv) }
  if (idx) gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idx); gl.bindVertexArray(null); return v
};
const qb = buf(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]));
