// 人・ちょうちん・家の絵（版木の形：輪郭は墨の線、面は平らな色）
const INK = '#1b2430';
function figure(g, x, y, S, type, pose, late) {
  g.save(); g.translate(x, y); g.scale(S / 128, S / 128); g.lineCap = g.lineJoin = 'round';
  const coat = late ? '#d8452f' : '#fbf3df', sh = late ? '#a82f22' : '#dccfae', leg = late ? '#4b2630' : '#33425c';
  const sw = pose < 4 ? Math.sin(pose / 4 * 6.283) * (type == 0 ? 25 : type == 2 ? 11 : 17) : 0, sit = pose == 5, lean = pose >= 4 ? (type == 2 ? .12 : 0) : type == 0 ? .20 : type == 2 ? .19 : .05, hy = sit ? 100 : 76;
  const limb = (x1, y1, x2, y2, w, c) => { g.strokeStyle = INK; g.lineWidth = w + 5; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke() };
  if (sit) { limb(60, 106, 88, 102, 11, leg); limb(88, 102, 90, 120, 10, leg) } else { limb(61, hy, 61 - sw, 120, 10, leg); limb(67, hy, 67 + sw, 120, 10, leg) }
  g.translate(64, hy); g.rotate(lean); g.translate(-64, -hy); g.translate(0, sit ? 22 : 0);
  if (type == 0) { g.fillStyle = INK; g.beginPath(); g.roundRect(35, 39, 20, 32, 8); g.fill(); g.fillStyle = late ? '#7a2a2a' : '#3f7f86'; g.beginPath(); g.roundRect(37.5, 41.5, 15, 27, 6); g.fill() }
  const body = () => { g.beginPath(); g.moveTo(52, 38); g.quadraticCurveTo(64, 32, 77, 38); g.quadraticCurveTo(86, 60, type == 1 ? 88 : 84, sit ? 84 : 88); g.quadraticCurveTo(64, 94, type == 1 ? 42 : 46, sit ? 84 : 88); g.quadraticCurveTo(45, 58, 52, 38); g.closePath() };
  body(); g.fillStyle = coat; g.fill(); g.save(); body(); g.clip(); g.fillStyle = sh; g.beginPath(); g.moveTo(44, 30); g.quadraticCurveTo(62, 60, 55, 96); g.lineTo(30, 96); g.lineTo(30, 30); g.fill(); g.restore(); body(); g.strokeStyle = INK; g.lineWidth = 3.4; g.stroke();
  if (type == 2) { limb(76, 50, 92, 66, 8, coat); g.strokeStyle = INK; g.lineWidth = 4.5; g.beginPath(); g.moveTo(93, 62); g.lineTo(98, sit ? 100 : 124); g.stroke() }
  else if (type == 0) limb(70, 48, 86 - sw * .2, 62 - sw * .15, 8, coat);
  else { limb(68, 48, 70 - sw * .5, 72, 8.5, coat); g.fillStyle = INK; g.beginPath(); g.roundRect(62 - sw * .5, 74, 20, 17, 3); g.fill(); g.fillStyle = late ? '#e9b37a' : '#c98b4b'; g.beginPath(); g.roundRect(64.5 - sw * .5, 76.5, 15, 12, 2); g.fill() }
  const hx = type == 2 ? 72 : 66, hd = type == 2 ? 22 : 18; g.fillStyle = '#f3cfa6'; g.strokeStyle = INK; g.lineWidth = 3.2; g.beginPath(); g.arc(hx, hd, 13, 0, 7); g.fill(); g.stroke();
  g.fillStyle = type == 2 ? '#d9d9d2' : INK; g.beginPath(); g.arc(hx, hd, 13.4, Math.PI * .82, Math.PI * 1.93); g.quadraticCurveTo(hx + 2, hd - 3, hx - 5, hd + 2); g.quadraticCurveTo(hx - 9, hd + 9, hx - 11, hd + 8); g.fill(); if (type == 2) { g.lineWidth = 2.4; g.stroke() }
  g.restore()
}
function mini(g, x, y, S, type, pose, late) {
  g.save(); g.translate(x, y); g.scale(S / 128, S / 128); g.lineCap = g.lineJoin = 'round';
  const line = late ? '#5c1714' : '#27384a', coat = late ? '#ee5a3c' : '#fffaec', sh = late ? '#c53c28' : '#dfd3b4', leg = late ? '#5c1714' : '#3a4f6b';
  const sw = pose < 4 ? Math.sin(pose / 4 * 6.283) * (type == 0 ? 24 : type == 2 ? 9 : 16) : 0, sit = pose == 5, hy = sit ? 108 : 88, lean = pose >= 4 ? (type == 2 ? .10 : 0) : type == 0 ? .22 : type == 2 ? .20 : .04;
  g.strokeStyle = leg; g.lineWidth = 13; g.beginPath(); if (sit) { g.moveTo(60, 112); g.lineTo(92, 116) } else { g.moveTo(57, hy); g.lineTo(57 - sw, 119); g.moveTo(71, hy); g.lineTo(71 + sw, 119) } g.stroke();
  g.translate(64, hy); g.rotate(lean); g.translate(-64, -hy + (sit ? 20 : 0));
  if (type == 0) { g.fillStyle = late ? '#8a2a22' : '#3f8d93'; g.strokeStyle = line; g.lineWidth = 4; g.beginPath(); g.roundRect(28, 50, 24, 34, 9); g.fill(); g.stroke() }
  const b = () => { g.beginPath(); g.moveTo(50, 46); g.quadraticCurveTo(64, 40, 78, 46); g.quadraticCurveTo(92, 70, 92, 92); g.quadraticCurveTo(64, 102, 36, 92); g.quadraticCurveTo(38, 68, 50, 46); g.closePath() };
  b(); g.fillStyle = coat; g.fill(); g.save(); b(); g.clip(); g.fillStyle = sh; g.fillRect(30, 30, 20, 80); g.restore(); b(); g.strokeStyle = line; g.lineWidth = 4.5; g.stroke();
  if (type == 2) { g.lineWidth = 6; g.beginPath(); g.moveTo(88, 66); g.lineTo(104, 70); g.lineTo(106, sit ? 100 : 124); g.stroke() }
  const hx = type == 2 ? 74 : 66; g.fillStyle = '#f6d3ab'; g.lineWidth = 4.5; g.beginPath(); g.arc(hx, 25, 19, 0, 7); g.fill(); g.stroke();
  g.fillStyle = type == 2 ? '#ece9df' : line; g.beginPath(); g.arc(hx, 25, 19.5, Math.PI * .84, Math.PI * 1.92); g.quadraticCurveTo(hx, 20, hx - 8, 30); g.quadraticCurveTo(hx - 12, 38, hx - 16, 35); g.fill(); if (type == 2) { g.lineWidth = 3.5; g.stroke() }
  g.restore()
}
function lantern(g, x, y, S, c1, c2) {
  g.save(); g.translate(x, y); g.scale(S / 128, S / 128); g.fillStyle = INK; g.beginPath(); g.roundRect(42, 14, 44, 10, 4); g.roundRect(44, 104, 40, 9, 4); g.fill();
  const q = g.createLinearGradient(0, 22, 0, 106); q.addColorStop(0, c2); q.addColorStop(.55, c1); q.addColorStop(1, '#fff3cf'); g.fillStyle = q; g.beginPath(); g.moveTo(40, 24); g.quadraticCurveTo(22, 64, 42, 105); g.lineTo(86, 105); g.quadraticCurveTo(106, 64, 88, 24); g.closePath(); g.fill();
  g.strokeStyle = 'rgba(90,40,20,.45)'; g.lineWidth = 2.5; for (let i = 1; i < 5; i++) { g.beginPath(); g.moveTo(34, 24 + i * 16); g.quadraticCurveTo(64, 30 + i * 16, 94, 24 + i * 16); g.stroke() } g.restore()
}
// わが家：行き先。戸があいて、中の灯りがもれている。戸口で猫が待つ
function home(g, x, y, S) {
  g.save(); g.translate(x, y); g.scale(S / 128, S / 128); g.lineJoin = g.lineCap = 'round'; g.lineWidth = 4; g.strokeStyle = INK; const f = (c, h) => { g.fillStyle = c; g.beginPath(); h(); g.closePath(); g.fill(); g.stroke() };
  g.save(); g.strokeStyle = '#fbf3df'; g.lineWidth = 6; g.beginPath(); g.moveTo(93, 26); g.bezierCurveTo(84, 20, 102, 14, 92, 4); g.stroke(); g.restore(); f('#7d5140', () => g.rect(87, 28, 12, 22));
  f('#f3e3bf', () => g.rect(24, 58, 80, 62)); g.fillStyle = '#b98a55'; g.fillRect(26, 108, 76, 10); f('#b5452f', () => { g.moveTo(8, 64); g.quadraticCurveTo(26, 56, 38, 26); g.lineTo(90, 26); g.quadraticCurveTo(102, 56, 120, 64) }); g.lineWidth = 2.6; for (let i = 1; i < 6; i++) { g.beginPath(); g.moveTo(38 + i * 8.7, 28); g.lineTo(14 + i * 16.7, 62); g.stroke() }
  g.lineWidth = 4; f('#ffd873', () => g.rect(32, 74, 25, 22)); g.lineWidth = 3; g.beginPath(); g.moveTo(44.5, 74); g.lineTo(44.5, 96); g.moveTo(32, 85); g.lineTo(57, 85); g.stroke(); g.lineWidth = 4; f('#ffe79a', () => g.rect(68, 74, 27, 46));
  g.fillStyle = INK; g.beginPath(); g.ellipse(81, 111, 8, 10, 0, 0, 7); g.arc(81, 97, 6.5, 0, 7); g.fill(); g.beginPath(); g.moveTo(75, 95); g.lineTo(75, 86); g.lineTo(80, 91); g.lineTo(82, 91); g.lineTo(87, 86); g.lineTo(87, 95); g.fill(); g.restore()
}
// たたまれたちょうちん：取り残された人の灯り。色だけでなく形でも分かるようにする
function folded(g, x, y, S) {
  g.save(); g.translate(x, y); g.scale(S / 128, S / 128); g.fillStyle = INK; g.beginPath(); g.roundRect(34, 58, 60, 9, 4); g.roundRect(36, 101, 56, 9, 4); g.fill();
  for (let i = 0; i < 4; i++) { const t = 67 + i * 8.6, w = i == 1 || i == 2 ? 39 : 35; g.fillStyle = i & 1 ? '#c9342a' : '#ee5238'; g.beginPath(); g.ellipse(64, t + 4.3, w, 5.6, 0, 0, 7); g.fill(); g.strokeStyle = 'rgba(70,20,14,.6)'; g.lineWidth = 2; g.stroke() }
  g.strokeStyle = '#f2b7a0'; g.lineWidth = 4; g.lineCap = 'round'; g.beginPath(); g.moveTo(64, 54); g.quadraticCurveTo(50, 42, 64, 32); g.quadraticCurveTo(76, 22, 64, 12); g.stroke(); g.restore()
}
// わらじ：出発した所のしるし
function waraji(g, x, y, S) {
  g.save(); g.translate(x, y); g.scale(S / 128, S / 128); g.lineJoin = g.lineCap = 'round';
  for (const [cx, cy, r] of [[43, 74, -.20], [85, 66, .16]]) {
    g.save(); g.translate(cx, cy); g.rotate(r); const sole = () => { g.beginPath(); g.moveTo(0, -46); g.bezierCurveTo(24, -46, 21, -10, 17, 6); g.bezierCurveTo(15, 22, 19, 46, 0, 46); g.bezierCurveTo(-19, 46, -15, 22, -17, 6); g.bezierCurveTo(-21, -10, -24, -46, 0, -46); g.closePath() };
    sole(); g.fillStyle = '#e9c880'; g.fill(); g.save(); sole(); g.clip(); g.strokeStyle = '#b98a43'; g.lineWidth = 2.6; for (let i = -5; i < 6; i++) { g.beginPath(); g.moveTo(-26, i * 9 - 4); g.quadraticCurveTo(0, i * 9 + 5, 26, i * 9 - 4); g.stroke() } g.restore(); sole(); g.strokeStyle = INK; g.lineWidth = 4; g.stroke();
    g.strokeStyle = '#c23a2c'; g.lineWidth = 6; g.beginPath(); g.moveTo(-16, 6); g.quadraticCurveTo(-9, -16, 0, -28); g.quadraticCurveTo(9, -16, 16, 6); g.stroke(); g.restore()
  } g.restore()
}
// 手：ここにさわれる、のしるし。指先は (50,14)
function hand(g, x, y, S) {
  g.save(); g.translate(x, y); g.scale(S / 128, S / 128); g.lineJoin = g.lineCap = 'round'; g.beginPath(); g.moveTo(41, 22); g.quadraticCurveTo(41, 12, 50, 12); g.quadraticCurveTo(59, 12, 59, 22); g.lineTo(60, 52); g.quadraticCurveTo(70, 46, 75, 55); g.quadraticCurveTo(85, 50, 89, 60); g.quadraticCurveTo(99, 57, 101, 68); g.quadraticCurveTo(104, 92, 92, 108); g.lineTo(92, 120); g.lineTo(52, 120); g.lineTo(51, 110); g.quadraticCurveTo(36, 98, 25, 78); g.quadraticCurveTo(21, 68, 30, 66); g.quadraticCurveTo(36, 66, 42, 76); g.closePath();
  g.fillStyle = '#fbe3c4'; g.fill(); g.strokeStyle = INK; g.lineWidth = 4.5; g.stroke(); g.lineWidth = 3; for (const [a, b] of [[60, 54], [75, 57], [89, 62]]) { g.beginPath(); g.moveTo(a, b); g.lineTo(a + 1, b + 17); g.stroke() }
  g.fillStyle = '#3f6f8a'; g.beginPath(); g.roundRect(46, 110, 52, 16, 4); g.fill(); g.lineWidth = 4; g.stroke(); g.restore()
}
// 停留所の柱：丸い板・時刻の板・石の台
function pole(g, x, y, S) {
  g.save(); g.translate(x, y); g.scale(S / 128, S / 128); g.lineJoin = g.lineCap = 'round'; g.strokeStyle = INK; g.lineWidth = 4; const f = (c, h) => { g.fillStyle = c; g.beginPath(); h(); g.closePath(); g.fill(); g.stroke() };
  f('#8d918a', () => { g.moveTo(42, 126); g.lineTo(86, 126); g.lineTo(80, 113); g.lineTo(48, 113) }); f('#e9e2cd', () => g.rect(60, 40, 8, 74)); f('#fbf3df', () => g.rect(44, 60, 40, 34)); g.lineWidth = 3; for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(51, 69 + i * 8); g.lineTo(77, 69 + i * 8); g.stroke() }
  g.lineWidth = 4; f('#e8b04a', () => g.arc(64, 31, 28, 0, 7)); g.fillStyle = INK; g.beginPath(); g.roundRect(46, 18, 36, 23, 5); g.fill(); g.beginPath(); g.arc(54, 43, 5, 0, 7); g.arc(74, 43, 5, 0, 7); g.fill(); g.fillStyle = '#fbf3df'; g.fillRect(50, 22, 12, 9); g.fillRect(66, 22, 12, 9); g.restore()
}
// ふきだし（雲のかたち）と、行ってしまうバス・電車
function cloud(g, x, y, S) {
  g.save(); g.translate(x, y); g.scale(S / 128, S / 128); g.lineJoin = 'round'; const b = () => { g.beginPath(); g.moveTo(22, 88); g.bezierCurveTo(2, 84, 2, 56, 20, 52); g.bezierCurveTo(14, 26, 44, 14, 58, 26); g.bezierCurveTo(74, 8, 108, 16, 108, 42); g.bezierCurveTo(128, 50, 126, 82, 106, 88); g.lineTo(74, 89); g.lineTo(60, 112); g.lineTo(56, 89); g.closePath() };
  b(); g.fillStyle = '#fbf3df'; g.fill(); g.strokeStyle = INK; g.lineWidth = 4.5; g.stroke(); g.restore()
}
function leaving(g, x, y, S, tram) {
  g.save(); g.translate(x, y); g.scale(S / 128, S / 128); g.lineJoin = g.lineCap = 'round'; g.strokeStyle = INK; g.lineWidth = 6; g.fillStyle = tram ? '#2f8a76' : '#d23a2c'; g.beginPath(); g.roundRect(36, 40, 86, 46, tram ? 6 : 11); g.fill(); g.stroke(); g.fillStyle = '#fff0c4'; g.lineWidth = 4; for (let i = 0; i < 4; i++) { g.beginPath(); g.rect(43 + i * 19, 48, 14, 17); g.fill(); g.stroke() }
  if (tram) { g.lineWidth = 5; g.beginPath(); g.moveTo(79, 40); g.lineTo(68, 24); g.lineTo(90, 24); g.stroke() } g.fillStyle = INK; for (const q of [56, 102]) { g.beginPath(); g.arc(q, 88, 9, 0, 7); g.fill() } g.strokeStyle = '#7f8a8c'; g.lineWidth = 6; for (const [a, b, c] of [[24, 48, 18], [26, 64, 24], [24, 80, 14]]) { g.beginPath(); g.moveTo(a, b); g.lineTo(a - c, b); g.stroke() } g.restore()
}
// 時計の文字盤と針
function dial(g, x, y, S) { g.save(); g.translate(x, y); g.scale(S / 128, S / 128); g.fillStyle = '#fbf3df'; g.strokeStyle = INK; g.lineWidth = 9; g.beginPath(); g.arc(64, 64, 52, 0, 7); g.fill(); g.stroke(); g.lineWidth = 6; for (let i = 0; i < 12; i++) { const a = i * .5236, r = i % 3 ? 42 : 36; g.beginPath(); g.moveTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r); g.lineTo(64 + Math.cos(a) * 45, 64 + Math.sin(a) * 45); g.stroke() } g.restore() }
function needle(g, x, y, S) { g.save(); g.translate(x, y); g.scale(S / 128, S / 128); g.strokeStyle = '#c8372b'; g.lineCap = 'round'; g.lineWidth = 10; g.beginPath(); g.moveTo(64, 72); g.lineTo(64, 26); g.stroke(); g.fillStyle = INK; g.beginPath(); g.arc(64, 64, 8, 0, 7); g.fill(); g.restore() }
// 絵を1枚の大きな版にまとめる：列0〜5＝歩く4コマ・立つ・すわる、行＝人×（ふつう・遅れ）
const AC = 8, AR = 12; // 行6〜11は、小さく見せるときの人
function atlas() {
  const c = document.createElement('canvas'); c.width = AC * 128; c.height = AR * 128; const g = c.getContext('2d');
  for (let k = 0; k < 3; k++) for (let L = 0; L < 2; L++) for (let q = 0; q < 6; q++) { figure(g, q * 128, (k * 2 + L) * 128, 128, k, q, L); mini(g, q * 128, (6 + k * 2 + L) * 128, 128, k, q, L) }
  lantern(g, 6 * 128, 0, 128, '#ffc95e', '#f3953c'); folded(g, 7 * 128, 0, 128); home(g, 6 * 128, 128, 128); waraji(g, 6 * 128, 256, 128); hand(g, 7 * 128, 256, 128); pole(g, 6 * 128, 384, 128); cloud(g, 7 * 128, 384, 128); leaving(g, 6 * 128, 512, 128, false); leaving(g, 7 * 128, 512, 128, true); dial(g, 6 * 128, 640, 128); needle(g, 7 * 128, 640, 128); g.fillStyle = '#fff'; g.beginPath(); g.arc(7 * 128 + 64, 128 + 64, 50, 0, 7); g.fill();
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); const t = tex(0, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); return t
}
