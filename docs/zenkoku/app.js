/* 土地の記憶カルテ 全国版 — 住まいを決める前に、その土地の過去を1枚に */
(() => {
  'use strict';

  const HAZ = 'https://disaportaldata.gsi.go.jp/raster/';
  const CJ = 'https://cyberjapandata.gsi.go.jp/xyz/';
  const LY = {
    flood: '01_flood_l2_shinsuishin_data',
    hanran: '01_flood_l2_kaokutoukai_hanran_data',
    doseki: '05_dosekiryukeikaikuiki',
    kyukei: '05_kyukeishakeikaikuiki',
    jisuberi: '05_jisuberikeikaikuiki',
    tsunami: '04_tsunami_newlegend_data',
    takashio: '03_hightide_l2_shinsuishin_data',
  };
  // 浸水深の凡例色（重ねるハザードマップの新しい凡例）
  const DEPTH = [
    { rgb: [247, 245, 169], label: '0.5m未満', lv: 1, min: 0.2, max: 0.5 },
    { rgb: [255, 216, 192], label: '0.5〜3m', lv: 2, min: 0.5, max: 3 },
    { rgb: [255, 183, 183], label: '3〜5m', lv: 3, min: 3, max: 5 },
    { rgb: [255, 145, 145], label: '5〜10m', lv: 3, min: 5, max: 10 },
    { rgb: [242, 133, 201], label: '10〜20m', lv: 3, min: 10, max: 20 },
    { rgb: [220, 122, 220], label: '20m以上', lv: 3, min: 20, max: 99 },
  ];
  const KIND_COLOR = { 洪水: '#2b6cb0', 土砂災害: '#8a5a2b', 地震: '#7a4fa0', 津波: '#1d3f8f', 高潮: '#1f8a8a', 火山災害: '#b8322a', その他: '#6b7780' };
  const SH_KIND = { 1: '洪水', 2: '土砂災害', 3: '高潮', 4: '地震', 5: '津波', 6: '大規模な火事', 7: '内水氾濫', 8: '火山' };
  const WALK = 80; // m/分（不動産の表示規約の目安）
  const VER = '20261209g';
  const NOW = new Date().getFullYear();

  const state = { here: null, radius: 5000, place: '', lf: null };
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtDist = (m) => (m < 1000 ? `${Math.round(m / 10) * 10}m` : `${(m / 1000).toFixed(1)}km`);
  const safeUrl = (u) => (/^https:\/\//.test(u || '') ? u : '');
  const isMobile = () => window.matchMedia('(max-width: 860px)').matches;

  function dist(a, b) {
    const R = 6371000, r = Math.PI / 180;
    const dLa = (b.la - a.la) * r, dLo = (b.lo - a.lo) * r;
    const h = Math.sin(dLa / 2) ** 2 + Math.cos(a.la * r) * Math.cos(b.la * r) * Math.sin(dLo / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  function wareki(y) {
    if (!y) return '';
    if (y >= 2019) return `令和${y - 2018 === 1 ? '元' : y - 2018}年`;
    if (y >= 1989) return `平成${y - 1988 === 1 ? '元' : y - 1988}年`;
    if (y >= 1926) return `昭和${y - 1925}年`;
    if (y >= 1912) return `大正${y - 1911}年`;
    if (y >= 1868) return `明治${y - 1867}年`;
    return y >= 1603 ? '江戸時代' : '';
  }
  function tileXY(la, lo, z) {
    const n = 2 ** z;
    const xf = ((lo + 180) / 360) * n;
    const rad = (la * Math.PI) / 180;
    const yf = ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n;
    const x = Math.floor(xf), y = Math.floor(yf);
    return { x, y, fx: xf - x, fy: yf - y, px: Math.floor((xf - x) * 256), py: Math.floor((yf - y) * 256), xf, yf };
  }

  // ---------- 地図 ----------
  const map = L.map('map', { zoomControl: true, preferCanvas: true }).setView([36.3, 138.4], 5);
  const gsiAttr = '<a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank" rel="noopener">地理院タイル</a>';
  const hazAttr = '<a href="https://disaportal.gsi.go.jp/" target="_blank" rel="noopener">重ねるハザードマップ</a>';
  const base = {
    '地理院 淡色地図': L.tileLayer(`${CJ}pale/{z}/{x}/{y}.png`, { maxZoom: 18, attribution: gsiAttr }),
    '写真（最新）': L.tileLayer(`${CJ}seamlessphoto/{z}/{x}/{y}.jpg`, { maxZoom: 18, attribution: gsiAttr }),
    '写真（1961〜69年）': L.tileLayer(`${CJ}ort_old10/{z}/{x}/{y}.png`, { maxZoom: 18, maxNativeZoom: 17, attribution: gsiAttr }),
    '写真（1945〜50年）': L.tileLayer(`${CJ}ort_USA10/{z}/{x}/{y}.png`, { maxZoom: 18, maxNativeZoom: 17, attribution: gsiAttr }),
  };
  base['地理院 淡色地図'].addTo(map);
  const hz = (k, o) => L.tileLayer(`${HAZ}${LY[k]}/{z}/{x}/{y}.png`, { maxNativeZoom: 17, maxZoom: 18, opacity: o, attribution: hazAttr, errorTileUrl: '' });
  const loreLayer = L.layerGroup();
  const shelterLayer = L.layerGroup();
  const over = {
    '自然災害伝承碑': loreLayer,
    '指定緊急避難場所（選んだ地点の近く）': shelterLayer,
    '洪水 浸水想定（想定最大規模）': hz('flood', 0.55),
    '家屋倒壊等氾濫想定区域（氾濫流）': hz('hanran', 0.6),
    '土砂災害警戒区域（土石流）': hz('doseki', 0.65),
    '土砂災害警戒区域（急傾斜地）': hz('kyukei', 0.65),
    '土砂災害警戒区域（地すべり）': hz('jisuberi', 0.65),
    '津波 浸水想定': hz('tsunami', 0.55),
    '高潮 浸水想定': hz('takashio', 0.55),
    '治水地形分類図（旧河道など）': L.tileLayer(`${CJ}lcmfc2/{z}/{x}/{y}.png`, { maxNativeZoom: 16, maxZoom: 18, opacity: 0.6, attribution: gsiAttr, errorTileUrl: '' }),
    '明治期の低湿地': L.tileLayer(`${CJ}swale/{z}/{x}/{y}.png`, { maxNativeZoom: 16, maxZoom: 18, opacity: 0.6, attribution: gsiAttr, errorTileUrl: '' }),
  };
  loreLayer.addTo(map);
  shelterLayer.addTo(map);
  over['洪水 浸水想定（想定最大規模）'].addTo(map);
  L.control.layers(base, over, { collapsed: true }).addTo(map);

  const legend = L.control({ position: 'bottomright' });
  legend.onAdd = () => {
    const d = L.DomUtil.create('div', 'legend');
    d.innerHTML = `<div><b>自然災害伝承碑</b></div>${['洪水', '土砂災害', '地震', '津波', '高潮'].map((k) => `<div><i style="background:${KIND_COLOR[k]}"></i>${k}</div>`).join('')}
      <div><i style="background:#2f7d5b;border-radius:2px"></i>指定緊急避難場所</div>`;
    return d;
  };
  legend.addTo(map);
  let hereMarker = null, ring = null;

  // ---------- 自然災害伝承碑（国土地理院・ズーム7のタイル） ----------
  const loreTiles = new Map();
  const loreSeen = new Set();
  // 碑の災害の種類が複数あるとき（例：「地震,津波」）は、碑が主に伝える側を選ぶ
  const KIND_RANK = ['津波', '高潮', '土砂災害', '洪水', '火山災害', '地震'];
  const pickKind = (kl) => KIND_RANK.find((k) => kl.includes(k)) || kl[0] || 'その他';
  const kindOf = (s) => pickKind(String(s || '').split(/[,、・\s]/).filter(Boolean));
  function parseLore(f) {
    const p = f.properties || {};
    const [lo, la] = f.geometry.coordinates;
    // 例：「高潮<br>(1791年9月4日(旧暦))」「洪水<br>(1896年7月21日)<br>(1896年8月12日)」「津波<br>(不明)」
    const toks = String(p.DisasterName || '').split(/<br\s*\/?>/i).map((s) => s.trim()).filter(Boolean);
    const evs = [];
    let last = '';
    for (const tk of toks) {
      const m = tk.match(/^([^（(]*)[（(](.*)[)）]$/);
      const dateOnly = /^\d{3,4}年/.test(tk);
      const nm0 = m ? m[1].trim() : dateOnly ? '' : tk;
      if (!m && !dateOnly) { last = nm0; continue; }
      const nm = nm0 || last;
      last = nm;
      const ym = (m ? m[2] : tk).match(/(\d{3,4})/);
      evs.push({ name: nm, y: ym ? +ym[1] : null });
    }
    if (last && !evs.some((e) => e.name === last)) evs.push({ name: last, y: null });
    const kl = String(p.DisasterKind || '').split(/[,、・\s]/).filter(Boolean);
    const seen = new Set();
    const evs2 = evs.filter((e) => {
      const k = `${e.name}:${e.y}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return e.y != null || !evs.some((o) => o.name === e.name && o.y != null);
    }).map((e, i, arr) => ({ ...e, kind: kl.length === arr.length ? kl[i] : pickKind(kl) }));
    const info = String(p.DisasterInfo || '').replace(/\[([^\]]*)\]\((https?:[^)]+)\)/g, '').replace(/<br\s*\/?>/gi, '\n').trim();
    const ly = String(p.LoreYear || '').match(/^\d{3,4}/);
    return {
      id: p.ID, n: String(p.LoreName || '').replace(/<br\s*\/?>/gi, ' '), ly: ly ? +ly[0] : null, a: p.Address || '',
      kind: kindOf(p.DisasterKind), kinds: String(p.DisasterKind || ''), evs: evs2, info, img: safeUrl(p.Image), la, lo,
    };
  }
  function addLoreMarker(s) {
    if (loreSeen.has(s.id)) return;
    loreSeen.add(s.id);
    const ys = s.evs.map((e) => e.y).filter(Boolean);
    L.circleMarker([s.la, s.lo], { radius: 6, color: '#fff', weight: 1.5, fillColor: KIND_COLOR[s.kind] || KIND_COLOR.その他, fillOpacity: 0.95 })
      .bindTooltip(`${esc(s.n)}<br>${ys.length ? esc(ys.join('・')) + '年 ' : ''}${esc(s.kinds)}`)
      .bindPopup(() => lorePopup(s), { maxWidth: 280 })
      .addTo(loreLayer);
  }
  function lorePopup(s) {
    return `<div class="lore-pop">${s.img ? `<img src="${esc(s.img)}" alt="${esc(s.n)}の写真" loading="lazy">` : ''}
      <b>${esc(s.n)}</b><div class="lp-sub">${esc(s.evs.map((e) => `${e.name}${e.y ? `（${e.y}年）` : ''}`).join('、'))}</div>
      <div class="lp-txt">${esc(s.info.slice(0, 160))}${s.info.length > 160 ? '…' : ''}</div>
      <div class="lp-sub">${esc(s.a)}${s.ly ? `・${s.ly}年建立` : ''}</div></div>`;
  }
  function loreTile(x, y) {
    const k = `${x}/${y}`;
    if (!loreTiles.has(k)) {
      const pr = fetch(`${CJ}disaster_lore_all/7/${x}/${y}.geojson`)
        .then((r) => (r.ok ? r.json() : { features: [] }))
        .then((j) => { const arr = (j.features || []).filter((f) => f.geometry).map(parseLore); arr.forEach(addLoreMarker); return arr; })
        .catch(() => { loreTiles.delete(k); return null; });
      loreTiles.set(k, pr);
    }
    return loreTiles.get(k);
  }
  async function loreAround(la, lo) {
    const t = tileXY(la, lo, 7);
    const tiles = [[t.x, t.y]];
    const dx = t.fx < 0.1 ? -1 : t.fx > 0.9 ? 1 : 0, dy = t.fy < 0.1 ? -1 : t.fy > 0.9 ? 1 : 0;
    if (dx) tiles.push([t.x + dx, t.y]);
    if (dy) tiles.push([t.x, t.y + dy]);
    if (dx && dy) tiles.push([t.x + dx, t.y + dy]);
    const parts = await Promise.all(tiles.map(([x, y]) => loreTile(x, y)));
    if (parts.every((p) => p === null)) return null;
    return parts.filter(Boolean).flat().map((s) => ({ ...s, d: dist({ la, lo }, s) })).sort((a, b) => a.d - b.d);
  }
  // 地図を動かしたとき、見えている範囲の碑も出す
  map.on('moveend', () => {
    if (map.getZoom() < 8) return;
    const b = map.getBounds();
    const a = tileXY(b.getNorth(), b.getWest(), 7), c = tileXY(b.getSouth(), b.getEast(), 7);
    for (let x = a.x; x <= c.x; x++) for (let y = a.y; y <= c.y; y++) loreTile(x, y);
  });

  // ---------- ハザードタイルの地点判定 ----------
  const tileCache = new Map();
  async function pixelAt(url0, la, lo, z) {
    const t = tileXY(la, lo, z);
    const url = `${url0}/${z}/${t.x}/${t.y}.png`;
    let img = tileCache.get(url);
    if (img === undefined) {
      try {
        const res = await fetch(url);
        img = res.ok ? await createImageBitmap(await res.blob()) : null;
      } catch { img = 'error'; }
      tileCache.set(url, img);
    }
    if (img === 'error') return 'error';
    if (!img) return null;
    const cv = new OffscreenCanvas(256, 256);
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0);
    const d = ctx.getImageData(t.px, t.py, 1, 1).data;
    return d[3] < 40 ? null : [d[0], d[1], d[2]];
  }
  function depthClass(rgb) {
    let best = null, bd = Infinity;
    for (const c of DEPTH) {
      const dd = (c.rgb[0] - rgb[0]) ** 2 + (c.rgb[1] - rgb[1]) ** 2 + (c.rgb[2] - rgb[2]) ** 2;
      if (dd < bd) { bd = dd; best = c; }
    }
    return bd > 2500 ? { label: '浸水の想定あり', lv: 2, max: null } : best;
  }
  // 土砂災害：警戒区域は黄、特別警戒区域は濃い赤
  const isRed = (rgb) => rgb && rgb[0] > 120 && rgb[1] < 90;
  const ok = (v) => v && v !== 'error';
  async function hazardsAt(la, lo) {
    const keys = Object.keys(LY);
    const vals = await Promise.all(keys.map((k) => pixelAt(HAZ + LY[k], la, lo, 17)));
    const v = Object.fromEntries(keys.map((k, i) => [k, vals[i]]));
    const err = vals.includes('error');
    const sed = [];
    for (const [k, name] of [['doseki', '土石流'], ['kyukei', '急傾斜地の崩壊'], ['jisuberi', '地すべり']]) {
      if (ok(v[k])) sed.push({ name, special: isRed(v[k]) });
    }
    return {
      err, sed,
      flood: ok(v.flood) ? depthClass(v.flood) : null,
      hanran: ok(v.hanran),
      tsunami: ok(v.tsunami) ? depthClass(v.tsunami) : null,
      takashio: ok(v.takashio) ? depthClass(v.takashio) : null,
    };
  }

  // ---------- 土地の成り立ち（地形分類のベクトルタイル＋明治期の低湿地） ----------
  let LF = null;
  const lfReady = fetch(`landform.json?v=${VER}`).then((r) => r.json()).then((j) => { LF = j; }).catch(() => { LF = { t: [], c: {} }; });
  function inRing(ring, x, y) {
    let ins = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i], [xj, yj] = ring[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) ins = !ins;
    }
    return ins;
  }
  const inPoly = (rings, x, y) => inRing(rings[0], x, y) && !rings.slice(1).some((h) => inRing(h, x, y));
  function inGeom(g, x, y) {
    if (!g) return false;
    if (g.type === 'Polygon') return inPoly(g.coordinates, x, y);
    if (g.type === 'MultiPolygon') return g.coordinates.some((p) => inPoly(p, x, y));
    return false;
  }
  function lfInfo(code) {
    if (code == null || !LF) return null;
    const i = LF.c[String(Number(code))];
    if (i == null) return null;
    const [name, origin, risk] = LF.t[i];
    if (!risk || /拡大/.test(origin)) return null;
    return { code: String(code), name, origin, risk };
  }
  async function landformAt(la, lo) {
    await lfReady;
    const z = 14, t = tileXY(la, lo, z);
    const get = async (layer) => {
      try {
        const r = await fetch(`${CJ}${layer}/${z}/${t.x}/${t.y}.geojson`);
        if (!r.ok) return null;
        const j = await r.json();
        const f = (j.features || []).find((ft) => inGeom(ft.geometry, lo, la));
        return f ? f.properties.code : null;
      } catch { return 'error'; }
    };
    const [nat, art, swale] = await Promise.all([
      get('experimental_landformclassification1'), get('experimental_landformclassification2'), pixelAt(`${CJ}swale`, la, lo, 16),
    ]);
    return { nat: lfInfo(nat), art: lfInfo(art), swale: ok(swale), err: nat === 'error' };
  }
  function lfLevel(name) {
    if (!name) return 'x';
    if (/旧河道|後背低地|旧水部|干拓地|盛土地|落堀|山麓堆積|地すべり|崖|天井川/.test(name)) return 2;
    if (/氾濫平野|扇状地|凹地|自然堤防|砂州|山地/.test(name)) return 1;
    return 0;
  }

  // ---------- 指定緊急避難場所（国土地理院） skhb01〜08 ----------
  const shelterCache = new Map();
  function shelterTile(layer, x, y) {
    const url = `${CJ}${layer}/10/${x}/${y}.geojson`;
    if (!shelterCache.has(url)) {
      shelterCache.set(url, fetch(url).then((r) => (r.ok ? r.json() : { features: [] })).then((j) => j.features.map((f) => ({
        n: f.properties.name, a: f.properties.address || '', lo: f.geometry.coordinates[0], la: f.geometry.coordinates[1],
        f: [1, 2, 3, 4, 5, 6, 7, 8].filter((k) => f.properties['disaster' + k] === 1),
      }))).catch(() => null));
    }
    return shelterCache.get(url);
  }
  async function sheltersAt(la, lo, kindNo) {
    const t = tileXY(la, lo, 10);
    const tiles = [[t.x, t.y]];
    const dx = t.fx < 0.15 ? -1 : t.fx > 0.85 ? 1 : 0, dy = t.fy < 0.15 ? -1 : t.fy > 0.85 ? 1 : 0;
    if (dx) tiles.push([t.x + dx, t.y]);
    if (dy) tiles.push([t.x, t.y + dy]);
    if (dx && dy) tiles.push([t.x + dx, t.y + dy]);
    const layer = `skhb0${kindNo}`;
    const parts = await Promise.all(tiles.map(([x, y]) => shelterTile(layer, x, y)));
    if (parts.some((p) => p === null)) return null;
    return parts.flat().map((s) => ({ ...s, d: dist({ la, lo }, s) })).sort((a, b) => a.d - b.d);
  }

  // ---------- 地名（逆ジオコーダ＋市区町村コード表） ----------
  let muniPromise = null;
  function muniTable() {
    if (!muniPromise) {
      muniPromise = fetch('https://maps.gsi.go.jp/js/muni.js').then((r) => r.text()).then((t) => {
        const m = {};
        for (const [, cd, v] of t.matchAll(/MUNI_ARRAY\["(\d+)"\]\s*=\s*'([^']*)'/g)) {
          const a = v.split(',');
          m[+cd] = `${a[1] || ''}${(a[3] || '').replace(/\s/g, '')}`;
        }
        return m;
      }).catch(() => ({}));
    }
    return muniPromise;
  }
  async function placeName(la, lo) {
    try {
      const [r, mt] = await Promise.all([fetch(`https://mreversegeocoder.gsi.go.jp/reverse-geocoder/LonLatToAddress?lat=${la}&lon=${lo}`).then((x) => x.json()), muniTable()]);
      const cd = r?.results?.muniCd, nm = r?.results?.lv01Nm;
      return `${(cd && mt[+cd]) || ''}${nm && nm !== '－' ? nm : ''}`;
    } catch { return ''; }
  }

  // ---------- 不動産情報ライブラリ（手元の中継 scripts/reinfolib_local.py があるときだけ） ----------
  // キーはブラウザに渡さない。中継が同じ住所の /lib/ でキーを付けて取り次ぐ
  const LIB_HOST = /^(127\.0\.0\.1|localhost)$/.test(location.hostname);
  const libReady = LIB_HOST
    ? fetch('/lib/ping').then((r) => (r.ok ? r.json() : null)).then((j) => !!(j && j.ok)).catch(() => false)
    : Promise.resolve(false);
  const libGet = (api, q) => fetch(`/lib/${api}?${new URLSearchParams(q)}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  // 点を含むタイルと、点に近い側の隣（2×2）。z=14 のタイルは約2km四方なので、半径1kmが入る
  const near4 = (la, lo, z) => {
    const t = tileXY(la, lo, z);
    const sx = t.fx < 0.5 ? -1 : 1, sy = t.fy < 0.5 ? -1 : 1;
    return [{ x: t.x, y: t.y }, { x: t.x + sx, y: t.y }, { x: t.x, y: t.y + sy }, { x: t.x + sx, y: t.y + sy }];
  };
  // 図形のいちばん近い頂点までの距離（図形の中なら0）
  function geomDist(g, here) {
    if (!g) return Infinity;
    if (inGeom(g, here.lo, here.la)) return 0;
    let best = Infinity;
    const walkC = (c) => {
      if (typeof c[0] === 'number') { best = Math.min(best, dist(here, { la: c[1], lo: c[0] })); return; }
      for (const s of c) walkC(s);
    };
    walkC(g.coordinates);
    return best;
  }
  const yen = (s) => { const m = String(s ?? '').replace(/,/g, '').match(/(\d+)/); return m ? +m[1] : null; };
  // 国土調査の災害の種類 → 碑と同じ色分け
  const XST_KIND = { 11: '洪水', 12: '洪水', 13: '高潮', 14: '高潮', 21: '土砂災害', 22: '土砂災害', 23: '土砂災害', 24: '土砂災害', 33: '地震', 34: '土砂災害', 37: '津波', 38: '津波' };
  const XST_WHAT = { 11: '浸水した範囲', 12: '堤防が切れた所', 13: '高潮で浸水した範囲', 14: '高潮で堤防が切れた所', 21: 'がけ崩れ', 22: '地すべり', 23: '土砂で川がせき止められた所', 24: '土石流', 33: '液状化', 34: '地震で崩れた所', 37: '津波の高さの記録', 38: '津波で浸水した範囲' };
  const XST_WORD = { 11: '浸水', 12: '堤防の決壊', 13: '高潮', 14: '高潮', 21: 'がけ崩れ', 22: '地すべり', 23: '土砂災害', 24: '土石流', 33: '液状化', 34: '地震', 37: '津波', 38: '津波' };
  // 出典の図の名前から、災害の名前だけを取り出す。
  // 「昭和33年9月台風第22号の水害(東京都)」→「昭和33年9月台風第22号の水害」、「岡山県（2011）平成23年９月台風12号浸水実績図．」→「平成23年９月台風12号」
  // 「平成30年７月豪雨災害対応検証報告書」→「平成30年７月豪雨」、「真備町台風17号による水害記録誌」→「台風17号」
  // 「荒川・隅田川流域浸水実績図(…)」「総社市水害区域図」のように、災害の名前がないものは null
  function eventName(src) {
    let s = String(src || '').replace(/[（(][^）)]*[）)]/g, '').replace(/[．.。\s]+$/g, '');
    for (let i = 0; i < 3; i++) {
      s = s.replace(/(の|による)?(浸水|被害|災害|水害)?(対応)?(検証)?(調査)?(実績図|区域図|範囲図|記録図|調査図|報告書|記録誌|災害誌|記録|誌|図|報告)$/, '')
        .replace(/(の|による)(水害|被害|災害|浸水域等?)$/, '').replace(/(の)?浸水域等?$/, '');
    }
    const era = s.search(/(明治|大正|昭和|平成|令和|\d{4}年|[１２]\d{3}年)/);
    if (era > 0) s = s.slice(era);
    else if (era < 0) {
      // 「真備町台風17号」の「真備町」のような、頭の地名だけ落とす（「伊勢湾台風」はそのまま）
      for (let i = 0; i < 2; i++) {
        const m = s.match(/^(.+?[都道府県市区町村郡])(?=.{0,5}(台風|豪雨|大雨|地震|津波|高潮|噴火))/);
        if (m) s = s.slice(m[1].length);
      }
    }
    if (!/台風|豪雨|大雨|地震|津波|水害|洪水|高潮|噴火|梅雨|前線|出水/.test(s) || s.length > 24) return null;
    return /^(大?洪水|浸水|水害|高潮|津波|地震|豪雨|大雨|台風|出水)$/.test(s) ? null : s;
  }

  // 国土調査（災害履歴）：この地点に重なる記録と、1km以内の記録。
  // 同じ年月・同じ種類の記録は、出典の図がちがっても1つの出来事にまとめる
  async function libDisasters(la, lo) {
    const here = { la, lo };
    const tiles = await Promise.all(near4(la, lo, 14).map((t) => libGet('XST001', { z: 14, x: t.x, y: t.y })));
    if (tiles.every((j) => !j)) return null;
    const g = new Map();
    for (const j of tiles) {
      for (const f of (j && j.features) || []) {
        const p = f.properties || {};
        const d = geomDist(f.geometry, here);
        if (d > 1000) continue;
        const ds = String(p.disaster_date ?? '');
        const y = +ds.slice(0, 4) >= 1500 ? +ds.slice(0, 4) : null, m = +ds.slice(4, 6) || null;
        const code = +p.disastertype_code;
        const k = `${y || '?'}-${m || '?'}:${code}`;
        const e = g.get(k) || { y, m, code, ev: null, kind: XST_KIND[code] || 'その他', what: XST_WHAT[code] || '', src: new Set(), d };
        e.d = Math.min(e.d, d);
        const src = String(p.disaster_source || '').trim();
        if (src) e.src.add(src);
        e.ev = e.ev || eventName(src);
        g.set(k, e);
      }
    }
    return [...g.values()].map((e) => ({
      ...e, src: [...e.src],
      // 名前：出典に災害の名前があればそれ、なければ「浸水」など種類のことば
      name: e.ev || XST_WORD[e.code] || '災害',
      when: e.y ? `${e.y}年${e.m ? `${e.m}月` : ''}` : '年不明',
    })).sort((a, b) => (a.d > 0) - (b.d > 0) || (b.y || 0) - (a.y || 0) || (b.m || 0) - (a.m || 0));
  }

  // 地価公示・地価調査：いちばん近い住宅地の地点を、1995年からたどる
  const pointsOf = (j) => ((j && j.features) || []).filter((f) => f.geometry && f.geometry.type === 'Point')
    .map((f) => ({ p: f.properties || {}, la: f.geometry.coordinates[1], lo: f.geometry.coordinates[0] }))
    .filter((q) => yen(q.p.u_current_years_price_ja));
  // 地価調査は7月1日、地価公示は1月1日の価格
  const isChosa = (p) => /7月1日/.test(p.target_year_name_ja || '') || /[（(]県[)）]/.test(p.standard_lot_number_ja || '');
  async function libPrices(la, lo) {
    const here = { la, lo };
    // 最新の年がまだ出ていないこともあるので、3年さかのぼる。それでもなければ範囲を広げる（z=13）
    let latest = null, list = [], answered = false;
    found: for (const z of [14, 13]) {
      for (const yr of [NOW, NOW - 1, NOW - 2]) {
        const tiles = await Promise.all(near4(la, lo, z).map((t) => libGet('XPT002', { z, x: t.x, y: t.y, year: yr, useCategoryCode: '00' })));
        if (tiles.some(Boolean)) answered = true;
        list = tiles.flatMap(pointsOf);
        if (list.length) { latest = yr; break found; }
      }
    }
    if (!list.length) return answered ? { none: true } : null;
    list.forEach((q) => { q.d = dist(here, q); });
    list.sort((a, b) => a.d - b.d);
    const pt = list[0], chosa = isChosa(pt.p);
    const t = tileXY(pt.la, pt.lo, 14);
    const series = [];
    for (let yr = latest; yr >= 1995; yr--) {
      const j = await libGet('XPT002', { z: 14, x: t.x, y: t.y, year: yr, priceClassification: chosa ? 1 : 0, useCategoryCode: '00' });
      const cand = pointsOf(j);
      // 同じ地点ID、なければ同じ場所（30m以内）の地点を同じ地点とみなす
      const same = cand.find((q) => q.p.point_id === pt.p.point_id) || cand.find((q) => dist(q, pt) <= 30);
      if (!same) { if (series.length) break; continue; }
      series.push({ y: yr, v: yen(same.p.u_current_years_price_ja) });
    }
    series.reverse();
    return {
      d: pt.d, chosa, kind: chosa ? '地価調査' : '地価公示', at: chosa ? '7月1日' : '1月1日',
      no: pt.p.standard_lot_number_ja || '', addr: pt.p.location || '', station: pt.p.nearest_station_name_ja || '', series,
    };
  }

  // 地点を選ぶたびに取りにいく。カルテの表示は先に出し、この欄だけ後から埋める
  function libAt(la, lo, seq) {
    state.lib = { loading: true };
    Promise.all([libDisasters(la, lo), libPrices(la, lo)]).then(([dis, price]) => {
      if (seq !== pickSeq) return;
      state.lib = { dis, price };
      renderLib();
    });
  }
  let libOn = false;
  libReady.then((ok) => {
    libOn = ok;
    if (!ok || !state.here || state.lib) return;
    libAt(state.here.la, state.here.lo, pickSeq);
    if (state.haz) render(); // カルテがもう出ていれば欄を足す。まだなら pick() の描画で入る
  });

  // ---------- カルテ作成 ----------
  let pickSeq = 0;
  async function pick(la, lo, opts = {}) {
    const seq = ++pickSeq;
    state.here = { la: +la.toFixed(5), lo: +lo.toFixed(5) };
    try { history.replaceState(null, '', `#${state.here.la},${state.here.lo}`); } catch { /* noop */ }
    if (hereMarker) hereMarker.remove();
    hereMarker = L.marker([la, lo], { title: 'カルテの地点' }).addTo(map);
    if (!opts.keepView) map.setView([la, lo], Math.max(map.getZoom(), 14));
    $('#hint').hidden = true;
    $('#empty').hidden = true;
    const out = $('#result');
    out.hidden = false;
    out.innerHTML = `<div class="skel" aria-label="カルテを作っています"><div class="sk sk-h"></div><div class="sk sk-v"></div><div class="tiles">${'<div class="sk sk-t"></div>'.repeat(4)}</div><p class="fine">伝承碑・地形・ハザードを読み込んでいます…</p></div>`;
    state.lib = null;
    if (libOn) libAt(la, lo, seq);
    const [name, haz, lf, lore] = await Promise.all([
      opts.name ? Promise.resolve(opts.name) : placeName(la, lo), hazardsAt(la, lo), landformAt(la, lo), loreAround(la, lo),
    ]);
    // 災害の種類に合った避難場所：津波 → 土砂 → 洪水 → 高潮 の順。どれもなければ地震
    const kinds = [];
    if (haz.tsunami) kinds.push(5);
    if (haz.sed.length) kinds.push(2);
    if (haz.flood || haz.hanran) kinds.push(1);
    if (haz.takashio) kinds.push(3);
    if (!kinds.length) kinds.push(4);
    const lists = await Promise.all(kinds.slice(0, 3).map((k) => sheltersAt(la, lo, k)));
    const shelBy = kinds.slice(0, 3).map((k, i) => ({ k, list: lists[i] || [] }));
    const shel = lists[0], shKind = kinds[0];
    if (seq !== pickSeq) return;
    Object.assign(state, { place: name || '選んだ地点', haz, lf, lore, shel, shKind, shelBy, sample: !!opts.sample });
    shelterLayer.clearLayers();
    for (const s of (shel || []).slice(0, 12)) {
      L.circleMarker([s.la, s.lo], { radius: 6, color: '#fff', weight: 1.5, fillColor: '#2f7d5b', fillOpacity: 1 })
        .bindTooltip(`${esc(s.n)}<br>${s.f.map((k) => SH_KIND[k]).join('・')}に対応`).addTo(shelterLayer);
    }
    render();
    if (!opts.sample && isMobile()) $('#chart').scrollIntoView({ behavior: 'smooth' });
  }

  // 碑が伝える災害を「出来事」にまとめる（同じ年・同じ名前は1つに）
  function loreEvents(list) {
    const g = new Map();
    for (const s of list) {
      for (const e of s.evs) {
        // 年が分かるものは「年＋種類」で1つの出来事にまとめる（「浅間山噴火」と「浅間山噴火ほか」など）
        const key = e.y ? `${e.y}:${e.kind}` : `?:${e.name}`;
        if (!g.has(key)) g.set(key, { y: e.y, name: e.name, kind: e.kind, stones: [] });
        const ev = g.get(key);
        if (e.name.length < ev.name.length) ev.name = e.name;
        if (!ev.stones.includes(s)) ev.stones.push(s);
      }
    }
    return [...g.values()].sort((a, b) => (b.y || 0) - (a.y || 0));
  }
  function maxGap(dated) {
    let best = { gap: 0, a: null, b: null };
    for (let i = 1; i < dated.length; i++) {
      const gp = dated[i].y - dated[i - 1].y;
      if (gp > best.gap) best = { gap: gp, a: dated[i - 1], b: dated[i] };
    }
    return best;
  }

  // ---------- 表示の部品 ----------
  const IC = {
    past: '<path d="M7 21h10M9 21V8.5L12 5l3 3.5V21"/><path d="M11 11h2M11 14h2"/>',
    land: '<path d="m12 4 9 4.5-9 4.5-9-4.5L12 4Z"/><path d="m3 13 9 4.5 9-4.5"/>',
    water: '<path d="M3 14c2 0 2-1.6 4.5-1.6S9.5 14 12 14s2-1.6 4.5-1.6S18.5 14 21 14"/><path d="M3 19c2 0 2-1.6 4.5-1.6S9.5 19 12 19s2-1.6 4.5-1.6S18.5 19 21 19"/><path d="M12 3.5v6.5m-2.6-2.6L12 10l2.6-2.6"/>',
    flag: '<path d="M6 21V4"/><path d="M6 4.5h11l-2.2 4 2.2 4H6"/>',
    check: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="m8.5 12.2 2.4 2.4 4.8-5"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
    print: '<path d="M7 9V4h10v5"/><rect x="4" y="9" width="16" height="7" rx="2"/><path d="M7 14h10v6H7z"/>',
    next: '<path d="M5 12h14m-5-5 5 5-5 5"/>',
  };
  const ic = (k) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${IC[k]}</svg>`;
  // 地形分類を、ひと言とリスクのタグに
  const LF_SHORT = {
    山地斜面等: ['山の斜面', ['土砂']], '崖・段丘崖': ['崖のそば', ['土砂']], 地すべり地形: ['過去に地すべりした斜面', ['土砂']],
    '台地・段丘': ['周りより高く、地盤のよい土地', []], 山麓堆積地形: ['山すそに土砂がたまった土地', ['土砂', '揺れ']],
    扇状地: ['谷の出口に土砂がたまった土地', ['浸水', '土砂']], 自然堤防: ['川の土砂が積もった、少し高い土地', ['浸水', '液状化']],
    天井川等: ['川底が周りより高い川のそば', ['浸水']], '砂州・砂丘': ['砂が積もってできた土地', ['液状化']],
    '凹地・浅い谷': ['雨水が集まりやすいくぼ地', ['浸水', '液状化']], '氾濫平野・海岸平野': ['川があふれてできた平地', ['浸水', '液状化', '揺れ']],
    '後背低地・湿地': ['水がたまりやすい、低い湿地', ['浸水', '液状化', '揺れ']], 旧河道: ['昔、川が流れていた所', ['浸水', '液状化', '揺れ']],
    落堀: ['堤防が切れたときにえぐれた所', ['浸水', '液状化']], '河川敷・浜': ['川原・浜', ['浸水', '液状化']],
    旧水部: ['昔の池・沼・海を埋めた所', ['液状化', '揺れ']], 切土地: ['山や台地を削った土地', ['土砂']], 農耕平坦化地: ['畑にするため平らにした土地', ['土砂']],
    干拓地: ['海や湖を干してつくった土地', ['浸水', '高潮', '液状化', '揺れ']], '盛土地・埋立地': ['土を盛って・埋めてつくった土地', ['浸水', '液状化', '揺れ']],
    山地: ['山', ['土砂']], 残丘状地形: ['平地に残った小山', ['土砂']], カルスト地形: ['石灰岩の土地', ['陥没']], '丘陵・小起伏地': ['なだらかな丘', ['土砂']],
    '火山地形（明瞭）': ['火山', ['噴火', '土砂']], '火山地形（やや不明瞭）': ['火山のすそ', ['土砂']], 火山性丘陵: ['火山でできた丘', ['土砂']],
    火山麓地形: ['火山のふもと', ['噴火', '土砂']], 低地: ['川や海に近い、低い土地', ['浸水', '液状化', '揺れ']], 砂丘: ['砂丘', ['液状化']],
    '山地・丘陵': ['山・丘', ['土砂']], 火山地形: ['火山', ['噴火', '土砂']],
  };
  const nrm = (s) => String(s || '').replace(/･/g, '・');
  const lfShort = (x) => (x ? LF_SHORT[nrm(x.name)] || [x.risk.split('。')[0], []] : null);
  const depthWord = (h) => (h.max == null ? '深さは地図で確認' : h.max <= 0.5 ? '床下ほど' : h.max <= 3 ? '1階が水につかる' : h.max <= 5 ? '2階まで水につかる' : h.max <= 10 ? '2階建てがほぼ沈む' : '家がすっぽり沈む');
  const walk = (d) => Math.max(1, Math.round(d / WALK));
  const num = (v) => (typeof v === 'number' ? v : 0);

  function render() {
    const { here, radius, haz, lf } = state;
    if (ring) ring.remove();
    ring = L.circle([here.la, here.lo], { radius, color: '#26466c', weight: 1.2, fill: false, dashArray: '5 4', interactive: false }).addTo(map);

    const loreAll = state.lore || [];
    const stones = loreAll.filter((s) => s.d <= radius);
    const nearest = loreAll[0];
    const events = loreEvents(stones);
    const dated = events.filter((e) => e.y).sort((a, b) => a.y - b.y);
    const lastEv = dated[dated.length - 1];
    const gap = dated.length >= 2 ? maxGap(dated) : null;
    const since = lastEv ? NOW - lastEv.y : null;
    const shList = state.shel || [];
    const sh0 = shList[0];
    const shKindName = SH_KIND[state.shKind];
    const muniName = (state.place.match(/^.+?[都道府県](.+?[市区町村])/) || [])[1] || '市区町村';
    const land = lf.art || lf.nat;
    const base0 = lf.art && lf.nat ? lf.nat : null; // 人工地形の下の、もとの地形
    const lfs = lfShort(land);
    const tags = [...new Set([...(lfs ? lfs[1] : []), ...(base0 ? lfShort(base0)[1] : [])])];

    // いまの想定：いちばん深い浸水を主役に
    const waters = [['flood', '川があふれたとき'], ['tsunami', '津波のとき'], ['takashio', '高潮のとき']]
      .filter(([k]) => haz[k]).map(([k, t]) => ({ k, t, h: haz[k] }));
    const deep = waters.slice().sort((a, b) => (b.h.max ?? 1) - (a.h.max ?? 1))[0];
    const sedSp = haz.sed.some((s) => s.special);
    const nowLv = haz.err && !waters.length && !haz.sed.length && !haz.hanran ? 'x'
      : Math.max(0, ...waters.map((w) => (w.k === 'tsunami' ? Math.max(2, w.h.lv) : w.h.lv)), haz.hanran ? 3 : 0, haz.sed.length ? (sedSp ? 3 : 2) : 0);
    const landLv = land ? lfLevel(land.name) : 'x';
    const pastLv = events.length ? 2 : 0;
    const shLv = !sh0 ? 'x' : sh0.d <= 1000 ? 0 : sh0.d <= 2000 ? 1 : sh0.d <= 3000 ? 2 : 3;

    // ひと言の見出し
    const kc = {};
    events.forEach((e) => { kc[e.kind] = (kc[e.kind] || 0) + 1 + e.stones.length; });
    const kr = Object.entries(kc).filter(([k]) => k !== 'その他').sort((a, b) => b[1] - a[1]);
    const topKind = kr[0]?.[0] || (events.length ? 'その他' : undefined);
    const topKinds = kr[1] && kr[1][1] >= kr[0][1] * 0.3 ? `${kr[0][0]}と${kr[1][0]}` : topKind;
    const zones = [['高潮', haz.takashio, '高潮の浸水想定区域'], ['津波', haz.tsunami, '津波の浸水想定区域'], ['土砂災害', haz.sed.length, '土砂災害警戒区域'],
      ['洪水', haz.hanran, '家屋倒壊等氾濫想定区域'], ['洪水', haz.flood && haz.flood.lv >= 2, '洪水の浸水想定区域']].filter((z) => z[1]);
    const zone = zones.find((z) => kr.slice(0, 2).some(([k]) => k === z[0])) || zones[0];
    const high = num(nowLv) >= 2;
    const vLv = Math.max(num(nowLv), num(landLv), pastLv ? 1 : 0);
    const head = topKind ? `${esc(topKinds === 'その他' ? '災害' : topKinds)}の記憶が残る土地` : state.lore ? '近くに災害の碑はない土地' : 'この土地のカルテ';
    const sub = [
      zone ? `いまも${zone[2]}の中です。` : '',
      !topKind && state.lore ? '碑がない＝安全、ではありません。' : '',
      high ? '契約の前に、建物の高さと避難の段取りまで確かめましょう。' : '下の「確かめること」を、不動産会社と確認しましょう。',
    ].join('');

    const tiles = [
      { to: 's-kioku', kn: '一', k: '過去の災害', lv: pastLv, v: events.length ? `${events.length}<small>つ</small>` : '0<small>つ</small>',
        n: lastEv ? `最後は${lastEv.y}年（${since}年前）` : nearest && state.lore ? `いちばん近い碑は${fmtDist(nearest.d)}先` : '碑の記録なし',
        b: since >= 50 && since >= (gap ? gap.gap : 0) ? `${since}年 記録なし` : gap && gap.gap >= 50 ? `${gap.gap}年の空白` : '' },
      { to: 's-naritachi', kn: '二', k: '土地の成り立ち', lv: landLv, v: land ? esc(nrm(land.name)) : '分類なし', long: land && nrm(land.name).length > 6,
        n: lfs ? esc(lfs[0]) : lf.err ? '読み込めませんでした' : '詳しい地形分類のない地域', b: base0 ? `もとは${esc(nrm(base0.name))}` : lf.swale ? '明治期は低湿地' : '' },
      { to: 's-ima', kn: '三', k: 'いまの想定（最大）', lv: nowLv,
        v: deep ? (deep.h.max == null ? '浸水' : esc(deep.h.label)) : haz.sed.length ? '土砂' : haz.err ? '—' : 'なし',
        n: deep ? `${deep.t.replace(/の?とき$/, '')}・${depthWord(deep.h)}` : haz.sed.length ? `土砂災害${sedSp ? '特別' : ''}警戒区域（${haz.sed.map((x) => x.name).join('・')}）` : haz.err ? '判定できませんでした' : '浸水・土砂の想定区域の外',
        b: [haz.hanran && '家屋倒壊', deep && haz.sed.length && (sedSp ? '土砂 特別警戒' : '土砂災害警戒')].filter(Boolean).join('・') + (haz.hanran || (deep && haz.sed.length) ? '区域' : '') },
      { to: 's-hinan', kn: '四', k: '避難先', lv: shLv, v: sh0 ? `徒歩${walk(sh0.d)}<small>分</small>` : '—',
        n: sh0 ? `${shKindName}のとき・${fmtDist(sh0.d)}` : '読み込めませんでした', b: sh0 && sh0.d > 3000 ? '3km以内になし' : '' },
    ];

    const checks = buildChecks({ stones, lastEv, sh0 });
    const today = new Date();
    const dstr = `${today.getFullYear()}年${today.getMonth() + 1}月${today.getDate()}日`;
    const SRC = (t) => `<span class="src">${t}</span>`;
    const insight = since >= 50 && since >= (gap ? gap.gap : 0)
      ? `<p class="insight">最後の記録（${lastEv.y}年「${esc(lastEv.name)}」）から<b>${since}年</b>。当時を覚えている人は少なくなっています。</p>`
      : gap && gap.gap >= 50 ? `<p class="insight"><b>${gap.gap}年</b>記録が途切れたあとに、${/^(大?洪水|浸水|水害|高潮|津波|地震|土砂災害|がけ崩れ)$/.test(gap.b.name) ? `${gap.b.y}年の${esc(gap.b.name)}` : `「${esc(gap.b.name)}」（${gap.b.y}年）`}が起きました。</p>`
        : lastEv ? `<p class="insight">最後の記録は<b>${lastEv.y}年</b>の「${esc(lastEv.name)}」です。</p>` : '';

    $('#result').innerHTML = `
      ${state.sample ? `<p class="sample">例として <b>${esc(state.place)}</b> を表示しています。住所を入れるか地図をタップすると、その場所のカルテになります。</p>` : ''}
      <div class="sheet-h">
        <div><span class="sheet-name">土地の記憶カルテ</span><span class="sheet-no">北緯 ${here.la.toFixed(4)}°　東経 ${here.lo.toFixed(4)}°</span></div>
        <div class="k-actions">
          <button type="button" class="btn ghost" id="b-share">${ic('link')}<span>共有</span></button>
          <button type="button" class="btn ghost" id="b-print">${ic('print')}<span>印刷</span></button>
        </div>
      </div>
      <table class="form">
        <tr><th scope="row">所在地</th><td colspan="3"><h2 class="k-place">${esc(state.place)}</h2></td></tr>
        <tr><th scope="row">作成日</th><td>${dstr}</td><th scope="row">碑の範囲</th><td>半径${fmtDist(radius)}</td></tr>
      </table>
      <div class="verdict" data-lv="${vLv}">
        <div class="v-label">所見</div>
        <p class="v-h">${head}</p>
        <p class="v-s">${sub}</p>
        ${vLv >= 2 ? `<span class="stamp" aria-label="要確認">要確認<small>${today.getMonth() + 1}.${today.getDate()}</small></span>` : ''}
      </div>

      <div class="tiles">
        ${tiles.map((t) => `<a class="tile" href="#${t.to}" data-to="${t.to}" data-lv="${t.lv}">
          <span class="t-k"><i>${t.kn}</i><b>${t.k}</b></span>
          <span class="t-v${t.long ? ' long' : ''}">${t.v}</span>
          <span class="t-n">${t.n}</span>
          ${t.b ? `<span class="t-b">${t.b}</span>` : ''}
        </a>`).join('')}
      </div>

      <nav class="knav" aria-label="カルテの項目">
        <a href="#s-kioku" data-to="s-kioku">記憶</a><a href="#s-naritachi" data-to="s-naritachi">成り立ち</a><a href="#s-ima" data-to="s-ima">いまの想定</a><a href="#s-hinan" data-to="s-hinan">避難先</a><a href="#s-check" data-to="s-check">確かめること</a>${state.lib ? '<a href="#s-lib" data-to="s-lib">価格</a>' : ''}
      </nav>

      <section class="sec" id="s-kioku">
        <div class="sec-h"><h3><i class="kn">一</i>この土地の記憶</h3>
          <div class="seg" role="group" aria-label="碑を探す範囲">${[2000, 5000, 10000].map((r) => `<button type="button" data-r="${r}" aria-pressed="${r === radius}">${fmtDist(r)}</button>`).join('')}</div>
        </div>
        ${stones.length ? `
          ${insight}
          ${timeline(dated, gap)}
          <div class="stones" id="lore-list">${stones.slice(0, 12).map((s, i) => stoneCard(s, i)).join('')}</div>
          <p class="fine">半径${fmtDist(radius)}の伝承碑 ${stones.length}基${stones.length > 12 ? `（近い12基を表示）` : ''}。カードを押すと碑文を読めます。${SRC('国土地理院 自然災害伝承碑')}</p>`
          : `<p class="empty-note">${state.lore ? `半径${fmtDist(radius)}に伝承碑はありません${nearest ? `（いちばん近い碑は ${fmtDist(nearest.d)} 先の「${esc(nearest.n)}」）` : ''}。碑がないことは、災害がなかったことを意味しません。` : '伝承碑のデータを読み込めませんでした。'}</p>`}
      </section>

      <section class="sec" id="s-naritachi">
        <div class="sec-h"><h3><i class="kn">二</i>土地の成り立ち</h3></div>
        ${land ? `<div class="lf2">
            <div class="lf2-t"><span class="lf2-name">${esc(nrm(land.name))}</span><span class="lf2-what">${esc(lfs[0])}</span></div>
            ${base0 ? `<div class="lf2-base">もとは <b>${esc(nrm(base0.name))}</b>（${esc(lfShort(base0)[0])}）</div>` : ''}
            ${tags.length || lf.swale ? `<div class="tags">${tags.map((t) => `<span class="tag" data-t="${t}">${t}</span>`).join('')}${lf.swale ? '<span class="tag" data-t="湿地">明治期は低湿地</span>' : ''}</div>` : ''}
          </div>`
          : `<p class="empty-note">${lf.err ? '地形分類を読み込めませんでした。' : 'この地点には詳しい地形分類（主な平野部で整備）がありません。'}${lf.swale ? '明治期の地図では低湿地でした。' : ''}</p>`}
        ${baSlider(here.la, here.lo)}
        ${land ? `<details class="more-d"><summary>国土地理院の説明を読む</summary>
          ${[lf.art, lf.nat].filter(Boolean).map((x) => `<p><b>${esc(nrm(x.name))}</b>　${esc(x.origin)}${esc(x.risk)}</p>`).join('')}
          <p class="fine">地形ごとの一般的な説明で、この地点だけのリスクを示すものではありません。</p></details>` : ''}
        <p class="fine">${SRC('国土地理院 地形分類・空中写真')}</p>
      </section>

      <section class="sec" id="s-ima">
        <div class="sec-h"><h3><i class="kn">三</i>いまの想定</h3></div>
        <div class="hz">
          ${houseSvg(deep && deep.h, haz.sed.length)}
          <div class="hz-main">${deep ? `
            <div class="hz-k">${deep.t}の浸水（最大）</div>
            <div class="hz-v">${deep.h.max == null ? 'あり' : esc(deep.h.label)}</div>
            <div class="hz-w">${depthWord(deep.h)}</div>` : haz.sed.length ? `
            <div class="hz-k">裏山・沢からの土砂</div>
            <div class="hz-v sed" data-lv="${sedSp ? 3 : 2}">${sedSp ? '特別警戒区域' : '警戒区域'}</div>
            <div class="hz-w">${haz.sed.map((x) => x.name).join('・')}のおそれ。浸水の想定はなし</div>` : `
            <div class="hz-k">浸水・土砂の想定</div>
            <div class="hz-v">なし</div>
            <div class="hz-w">${haz.err ? '一部を判定できませんでした' : '洪水・津波・高潮・土砂の想定区域の外'}</div>`}
          </div>
        </div>
        <ul class="hz-list">
          ${hzRow('洪水', haz.flood ? haz.flood.label : '区域外', haz.flood ? haz.flood.lv : 0)}
          ${hzRow('家屋倒壊（氾濫流）', haz.hanran ? '区域内' : '区域外', haz.hanran ? 3 : 0)}
          ${hzRow('土砂災害', haz.sed.length ? `${sedSp ? '特別警戒区域' : '警戒区域'}` : '区域外', haz.sed.length ? (sedSp ? 3 : 2) : 0, haz.sed.map((s) => s.name).join('・'))}
          ${hzRow('津波', haz.tsunami ? haz.tsunami.label : '想定なし', haz.tsunami ? Math.max(2, haz.tsunami.lv) : 0)}
          ${hzRow('高潮', haz.takashio ? haz.takashio.label : '想定なし', haz.takashio ? haz.takashio.lv : 0)}
        </ul>
        ${haz.err ? '<p class="fine">一部のデータを読み込めませんでした。</p>' : ''}
        <p class="fine">国・都道府県の想定（想定最大規模）を、地点で読み取ったもの。${SRC('重ねるハザードマップ')}</p>
      </section>

      <section class="sec" id="s-hinan">
        <div class="sec-h"><h3><i class="kn">四</i>避難先</h3></div>
        <ul class="sh">${state.shelBy.map(({ k, list }) => {
          const s = list[0];
          const lv = !s || s.d > 3000 ? 3 : s.d > 2000 ? 2 : s.d > 1000 ? 1 : 0;
          return `<li data-lv="${lv}"><span class="sh-k">${SH_KIND[k]}のとき</span>${s && s.d <= 5000
            ? `<span class="sh-n">${esc(s.n)}</span><span class="sh-t"><b>徒歩${walk(s.d)}分</b><small>${fmtDist(s.d)}</small></span>`
            : '<span class="sh-n none">5km以内にありません</span><span></span>'}</li>`;
        }).join('')}</ul>
        ${!sh0 || sh0.d > 3000 ? `<p class="warn">3km以内に、${shKindName}に対応した避難場所がありません。${esc(muniName)}の「広域避難」の案内を確かめてください。</p>` : ''}
        <p class="fine">徒歩は直線距離から（分速80m）。開設の状況は${esc(muniName)}の発表で。${SRC('国土地理院 指定緊急避難場所')}</p>
      </section>

      <section class="sec" id="s-check">
        <div class="sec-h"><h3><i class="kn">五</i>契約の前に確かめること</h3><span class="cnt" id="chk-cnt">0/${checks.length}</span></div>
        <ul class="todo">${checks.map((c, i) => `<li><input type="checkbox" id="chk-${i}"><label for="chk-${i}"><b>${c.t}</b><span>${c.why}</span></label></li>`).join('')}</ul>
      </section>

      ${state.lib ? '<section class="sec" id="s-lib"></section>' : `<section class="next">
        <p class="next-h">次の段階　不動産情報ライブラリとつなぐ（準備中）</p>
        <div class="flow">
          <span>災害履歴<small>XST001</small></span><span>取引価格・地価<small>XIT001・XPT002</small></span><span>液状化・盛土<small>XKT025・XKT020</small></span>
          ${ic('next')}<b>同じ年表に</b>
        </div>
        <p class="fine">災害のあと価格はどう動き、記憶が薄れると戻るのか。そこまで1枚で見えるようにします。</p>
      </section>`}

      <p class="foot-note">公開データからの目安です。正式な区域と避難情報は、${esc(muniName)}のハザードマップと発表で確かめてください。
        <a href="https://disaportal.gsi.go.jp/maps/?ll=${here.la},${here.lo}&z=16&base=pale&vs=c1j0l0u0" target="_blank" rel="noopener">重ねるハザードマップで見る</a></p>`;

    const R = $('#result');
    R.classList.remove('result-in');
    void R.offsetWidth;
    R.classList.add('result-in');
    bindResult(stones);
    renderLib();
  }

  function bindResult(stones) {
    $('#b-print').onclick = () => window.print();
    $('#b-share').onclick = async (e) => {
      const b = e.currentTarget;
      try {
        if (navigator.share && isMobile()) await navigator.share({ title: `土地の記憶カルテ｜${state.place}`, url: location.href });
        else { await navigator.clipboard.writeText(location.href); b.querySelector('span').textContent = 'コピーしました'; }
      } catch { /* 共有を閉じたとき */ }
    };
    document.querySelectorAll('.seg [data-r]').forEach((b) => (b.onclick = () => { state.radius = +b.dataset.r; render(); $('#s-kioku').scrollIntoView({ block: 'start' }); }));
    document.querySelectorAll('[data-to]').forEach((a) => (a.onclick = (e) => {
      e.preventDefault();
      document.getElementById(a.dataset.to).scrollIntoView({ behavior: 'smooth', block: 'start' });
    }));
    document.querySelectorAll('.sc').forEach((b) => (b.onclick = () => openStone(stones[+b.dataset.i])));
    // 昔と今の写真
    const ba = $('.ba');
    if (ba) {
      const rg = ba.querySelector('input');
      rg.oninput = () => ba.style.setProperty('--p', `${rg.value}%`);
      document.querySelectorAll('.era button').forEach((b) => (b.onclick = () => {
        document.querySelectorAll('.era button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
        ba.querySelectorAll('.ba-layer.old').forEach((l) => { l.hidden = l.dataset.era !== b.dataset.era; });
        ba.querySelector('.ba-tag.l').textContent = b.textContent;
      }));
    }
    const cnt = $('#chk-cnt');
    const boxes = [...document.querySelectorAll('.todo input')];
    boxes.forEach((x) => (x.onchange = () => { cnt.textContent = `${boxes.filter((y) => y.checked).length}/${boxes.length}`; }));
  }

  function hzRow(name, v, lv, note = '') {
    return `<li data-lv="${lv}"><span>${name}${note ? `<small>${esc(note)}</small>` : ''}</span><b>${esc(v)}</b></li>`;
  }

  // ---------- 碑のカード ----------
  function stoneCard(s, i) {
    const ys = s.evs.filter((e) => e.y);
    const top = ys.length ? ys[ys.length - 1].y : s.ly;
    const c = KIND_COLOR[s.kind] || KIND_COLOR.その他;
    return `<button type="button" class="sc" data-i="${i}" style="--k:${c}" aria-label="${esc(s.n)}の碑文を読む">
      <span class="sc-img">${s.img ? `<img src="${esc(s.img)}" alt=""${i < 4 ? '' : ' loading="lazy"'}>` : '<span class="sc-ph">碑</span>'}<span class="sc-kind">${esc(s.kind)}</span></span>
      <span class="sc-yr">${top ? `${top}<small>${esc(wareki(top))}</small>` : '年不明'}</span>
      <span class="sc-n">${esc(s.n)}</span>
      <span class="sc-d">${fmtDist(s.d)}</span>
    </button>`;
  }
  function openStone(s) {
    const d = $('#dlg');
    if (!d || !s) return;
    d.innerHTML = `<div class="dlg-in">
      ${s.img ? `<img class="dlg-img" src="${esc(s.img)}" alt="${esc(s.n)}の写真">` : ''}
      <div class="dlg-body">
        <p class="dlg-k" style="--k:${KIND_COLOR[s.kind] || KIND_COLOR.その他}">${esc(s.kinds || s.kind)}</p>
        <h3>${esc(s.n)}</h3>
        <div class="chips">${s.evs.map((e) => `<span class="chip">${esc(e.name)}${e.y ? `・${e.y}年` : ''}</span>`).join('')}</div>
        <p class="dlg-txt">${esc(s.info).replace(/\n/g, '<br>')}</p>
        <p class="fine">${fmtDist(s.d)}・${esc(s.a)}${s.ly ? `・${s.ly}年建立` : ''}</p>
        <div class="dlg-act"><button type="button" class="btn" id="dlg-map">地図で見る</button><button type="button" class="btn ghost" id="dlg-close">閉じる</button></div>
      </div></div>`;
    d.showModal();
    $('#dlg-close').onclick = () => d.close();
    $('#dlg-map').onclick = () => {
      d.close();
      map.flyTo([s.la, s.lo], 16, { duration: 0.8 });
      if (isMobile()) $('.map-wrap').scrollIntoView({ behavior: 'smooth' });
    };
  }

  // ---------- 年表（HTMLで描き、文字の大きさを保つ） ----------
  function timeline(dated, gap) {
    if (!dated.length) return '';
    const minY = Math.min(...dated.map((e) => e.y));
    const y0 = Math.min(1900, Math.floor((minY - 10) / 50) * 50), y1 = NOW + 3;
    const p = (y) => ((y - y0) / (y1 - y0)) * 100;
    const step = y1 - y0 > 260 ? 100 : 50;
    const ticks = [];
    for (let y = Math.ceil(y0 / step) * step; y <= NOW; y += step) if ((NOW - y) / (y1 - y0) > 0.11) ticks.push(y);
    const last = dated[dated.length - 1], first = dated[0], since = NOW - last.y;
    const band = (a, b, cls, txt) => `<div class="tl-band ${cls}" style="left:${p(a).toFixed(2)}%;width:${Math.max(0.6, p(b) - p(a)).toFixed(2)}%"><span>${txt}</span></div>`;
    const lab = (e, al) => `<span class="tl-lab ${al}" style="left:${p(e.y).toFixed(2)}%"><b>${e.y}</b>${esc(e.name.length > 10 ? `${e.name.slice(0, 10)}…` : e.name)}</span>`;
    const al = (e) => (p(e.y) < 18 ? 'al-l' : p(e.y) > 82 ? 'al-r' : '');
    return `<div class="tl" role="img" aria-label="碑が伝える災害の年表：${first.y}年から${last.y}年まで${dated.length}件${gap && gap.gap >= 30 ? `、最も長い空白は${gap.gap}年` : ''}">
      <div class="tl-labs">${lab(first, al(first))}${last !== first ? lab(last, al(last)) : ''}</div>
      <div class="tl-track">
        ${gap && gap.gap >= 30 ? band(gap.a.y, gap.b.y, 'gap', `${gap.gap}年 記録なし`) : ''}
        ${since >= 10 ? band(last.y, NOW, 'since', `いま ${since}年`) : ''}
        ${dated.map((e) => `<i class="tl-dot" style="left:${p(e.y).toFixed(2)}%;--c:${KIND_COLOR[e.kind] || KIND_COLOR.その他};--s:${Math.min(20, 10 + e.stones.length * 2)}px" title="${e.y}年 ${esc(e.name)}（碑${e.stones.length}基）"></i>`).join('')}
        <span class="tl-now" style="left:${p(NOW).toFixed(2)}%"></span>
      </div>
      <div class="tl-ticks">${ticks.map((t) => `<span style="left:${p(t).toFixed(2)}%">${t}</span>`).join('')}<span class="now" style="left:${p(NOW).toFixed(2)}%">今</span></div>
    </div>
    <div class="kinds">${[...new Set(dated.map((e) => e.kind))].map((k) => `<span><i style="background:${KIND_COLOR[k] || KIND_COLOR.その他}"></i>${esc(k)}</span>`).join('')}<span class="muted">●の大きさ＝碑の数</span></div>`;
  }

  // ---------- 六 価格と記憶を同じ年表に（不動産情報ライブラリ） ----------
  const LIB_CREDIT = 'このサービスは、国土交通省の不動産情報ライブラリのAPI機能を使用していますが、提供情報の最新性、正確性、完全性等が保証されたものではありません。';
  const GENERIC = /^(大?洪水|浸水|水害|高潮|津波|地震|土砂災害|がけ崩れ|地すべり|土石流|液状化|堤防の決壊)$/;
  // 文の中での災害の呼び方。「昭和33年…台風」のように年が名前に入っていれば、年を重ねて書かない
  const evName = (e) => (GENERIC.test(e.name) ? `${e.y}年${e.m ? `${e.m}月` : ''}の${esc(e.name)}`
    : /^(明治|大正|昭和|平成|令和)/.test(e.name) ? `「${esc(e.name)}」` : `${e.y}年の「${esc(e.name)}」`);
  const man = (v) => (v >= 10000 ? `${(v / 10000).toFixed(v >= 1e6 ? 0 : 1).replace(/\.0$/, '')}万円` : `${v.toLocaleString()}円`);
  const pctTxt = (x) => `${x > 0 ? '+' : x < 0 ? '−' : '±'}${Math.abs(x).toFixed(1)}%`;

  function renderLib() {
    const box = document.getElementById('s-lib');
    if (!box || !state.lib) return;
    const head = '<div class="sec-h"><h3><i class="kn">六</i>価格と記憶を同じ年表に</h3></div>';
    if (state.lib.loading) {
      box.innerHTML = `${head}<div class="sk sk-pc"></div><p class="fine">不動産情報ライブラリから、国の災害の記録と地価を読み込んでいます。初めての地点は30秒ほどかかります…</p>`;
      return;
    }
    const { dis, price } = state.lib;
    const ser = (price && price.series) || [];
    const y0 = ser.length ? ser[0].y : null, y1 = ser.length ? ser[ser.length - 1].y : null;
    // 年表に載せる災害：国の調査（1km以内）と、碑（カルテの範囲）。同じ年・同じ種類はひとつに
    const lore = loreEvents((state.lore || []).filter((s) => s.d <= state.radius)).filter((e) => e.y);
    const marks = new Map();
    const addMark = (e, from) => {
      const k = `${e.y}:${e.kind}`;
      const m = marks.get(k) || { y: e.y, m: e.m || null, kind: e.kind, name: e.name, from: new Set(), here: false };
      if (GENERIC.test(m.name) && !GENERIC.test(e.name)) m.name = e.name; // 「浸水」より碑の「カスリーン台風」などを名前に
      m.from.add(from);
      if (from === '国の調査' && e.d === 0) m.here = true;
      if (from === '国の調査' && !m.m) m.m = e.m || null;
      marks.set(k, m);
    };
    (dis || []).filter((e) => e.y).forEach((e) => addMark(e, '国の調査'));
    lore.forEach((e) => addMark(e, '碑'));
    const inRange = [...marks.values()].filter((m) => y0 && m.y >= y0 && m.y <= y1).sort((a, b) => a.y - b.y);
    // グラフより前の災害（地価をたどれるのは1995年から。地点によってはもっと後から）
    const before = [...marks.values()].filter((m) => y0 && m.y < y0).sort((a, b) => b.y - a.y || (b.m || 0) - (a.m || 0) || b.here - a.here);

    // ひと言：いちばん確かな災害（この地点に重なる国の記録 → 近くの国の記録 → 碑）の前後で、価格がどう動いたか
    const vOf = (y) => (ser.find((s) => s.y === y) || {}).v;
    const tier = (m) => (m.here ? 0 : m.from.has('国の調査') ? 1 : 2);
    const key = inRange.filter((m) => m.y < y1).sort((a, b) => tier(a) - tier(b) || b.y - a.y)[0];
    let insight = '';
    if (key) {
      // 地価公示は1月1日、地価調査は7月1日の価格。災害の前と後の値をとる
      const early = price.chosa && key.m && key.m < 7;
      const yb = early ? key.y - 1 : key.y, ya = early ? key.y : key.y + 1;
      const vb = vOf(yb), va = vOf(ya);
      if (vb && va) {
        const ch = ((va - vb) / vb) * 100;
        // 災害の前から下がっていた土地もあるので、その前の数年の動き（年あたり）を添える
        const k0 = ser.find((s) => s.y >= yb - 5 && s.y < yb);
        const trend = k0 && yb - k0.y >= 3 ? `（その前の${yb - k0.y}年は、年に${pctTxt((Math.pow(vb / k0.v, 1 / (yb - k0.y)) - 1) * 100)}）` : '';
        if (ch < -0.05) {
          const back = ser.find((s) => s.y > ya && s.v >= vb);
          insight = `${evName(key)}のあと、近くの地価は<b>${pctTxt(ch)}</b>${trend}。` + (back
            ? `災害の前の値に戻ったのは${back.y}年、<b>${back.y - key.y}年後</b>でした。`
            : `${y1}年になっても、災害の前の<b>${Math.round((vOf(y1) / vb) * 100)}%</b>のままです。`);
        } else {
          insight = `${evName(key)}のあとも、近くの地価は<b>${pctTxt(ch)}</b>と下がっていません。`;
        }
      }
    }
    if (!insight && ser.length >= 2) {
      const r = ser[ser.length - 1].v / ser[0].v;
      const moved = r >= 1.1 ? `<b>${r.toFixed(1)}倍</b>になりました` : r <= 0.9 ? `<b>${Math.round(r * 100)}%</b>に下がりました` : `<b>${pctTxt((r - 1) * 100)}</b>で、ほぼ横ばいです`;
      const last = !inRange.length && before[0];
      // 災害がグラフより前にしかない土地：記録が途切れてからの年数と、その間の地価の動きを並べる
      insight = last
        ? `最後の災害の記録（${evName(last)}）から<b>${NOW - last.y}年</b>。${y0}年からの${y1 - y0}年で、近くの地価は${moved}。`
        : `${y0}年から${y1}年までに、近くの地価は${moved}。${inRange.length ? '' : 'この間も、それより前も、近くの碑と国の調査に災害の記録はありません。'}`;
    }

    const priceBlock = !price ? '<p class="empty-note">地価を読み込めませんでした。</p>'
      : price.none ? '<p class="empty-note">近く（約4km）に、住宅地の地価公示・地価調査の地点がありません。</p>'
        : `${priceChart(ser, inRange, price)}
          <p class="fine">${esc(price.kind)}の地点「${esc(price.no)}」（${esc(price.addr)}、ここから${fmtDist(price.d)}）の住宅地の価格。毎年${price.at}時点の1㎡あたり。${inRange.length ? '縦の線は災害の年です。' : ''}${before.length ? `${y0}年より前の災害：${before.slice(0, 4).map((m) => `${m.y}年${m.m ? `${m.m}月` : ''}の${esc(m.name)}${m.here ? '（この地点）' : ''}`).join('、')}${before.length > 4 ? ' ほか' : ''}。` : ''}</p>
          <details class="more-d"><summary>数字で見る</summary>
            <table class="pt"><thead><tr><th scope="col">年</th><th scope="col">1㎡あたり</th><th scope="col">前年比</th><th scope="col">この年の災害</th></tr></thead><tbody>
            ${ser.map((s, i) => `<tr><th scope="row">${s.y}</th><td>${s.v.toLocaleString()}円</td><td>${i ? pctTxt(((s.v - ser[i - 1].v) / ser[i - 1].v) * 100) : '—'}</td><td>${inRange.filter((m) => m.y === s.y).map((m) => esc(m.name)).join('、')}</td></tr>`).join('')}
            </tbody></table></details>`;

    const disBlock = dis === null ? '<p class="empty-note">国の災害の記録を読み込めませんでした。</p>'
      : !dis.length ? '<p class="empty-note">1km以内に、国の調査で記録された災害はありません。記録がないことは、災害がなかったことを意味しません。</p>'
        : `<ul class="dl">${dis.slice(0, 8).map((e) => `<li style="--k:${KIND_COLOR[e.kind] || KIND_COLOR.その他}">
            <span class="dl-y">${e.y ? `${e.y}<small>${e.m ? `${e.m}月・` : ''}${esc(wareki(e.y))}</small>` : '年不明'}</span>
            <span class="dl-n">${esc(e.name)}<small>${esc(e.what)}${e.src.length ? `｜出典：${esc(e.src.map((x) => x.replace(/[．.。]+$/, '')).join('、'))}` : ''}</small></span>
            <span class="dl-d">${e.d === 0 ? '<b>この地点</b>' : `${fmtDist(e.d)}先`}</span></li>`).join('')}</ul>
          ${dis.length > 8 ? `<p class="fine">ほか${dis.length - 8}件。</p>` : ''}`;

    box.innerHTML = `${head}
      ${insight ? `<p class="insight">${insight}</p>` : ''}
      ${priceBlock}
      <h4 class="lib-sub">国の調査に残る災害（半径1km）</h4>
      ${disBlock}
      <p class="fine">価格は景気や周りの開発でも動きます。災害だけの影響を示すものではありません。${'<span class="src">国土交通省 不動産情報ライブラリ（災害履歴・地価公示・地価調査）</span>'}</p>
      <p class="fine lib-credit">${LIB_CREDIT}この欄は、カルテの作成者の責任で表示しています。</p>`;
    bindChart(box, ser, inRange);
  }

  // 地価の折れ線。線はSVG、文字はHTMLで置いて大きさを保つ（年表と同じ作り）
  function priceChart(ser, marks, price) {
    if (ser.length < 2) return ser.length ? `<p class="empty-note">${ser[0].y}年：1㎡あたり${ser[0].v.toLocaleString()}円（たどれる年が1年分だけです）</p>` : '';
    const y0 = ser[0].y, y1 = ser[ser.length - 1].y;
    const vs = ser.map((s) => s.v), hi = Math.max(...vs), lo0 = Math.min(...vs);
    const base = lo0 < hi * 0.4 ? 0 : lo0;
    const raw = (hi - base) / 3, mag = 10 ** Math.floor(Math.log10(raw || 1));
    const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((s) => s >= raw);
    const yLo = Math.floor(base / step) * step, yHi = Math.ceil(hi / step) * step + (Math.ceil(hi / step) * step === hi ? step : 0);
    const px = (y) => ((y - y0) / Math.max(1, y1 - y0)) * 100;
    const py = (v) => (1 - (v - yLo) / (yHi - yLo)) * 100;
    const line = ser.map((s, i) => `${i ? 'L' : 'M'}${(px(s.y) * 10).toFixed(1)} ${(py(s.v) * 10).toFixed(1)}`).join('');
    const area = `${line}L${(px(y1) * 10).toFixed(1)} 1000L0 1000Z`;
    const grid = [];
    for (let v = yLo; v <= yHi + 1; v += step) grid.push(v);
    const tickStep = y1 - y0 > 20 ? 10 : 5;
    const ticks = [];
    for (let y = Math.ceil(y0 / tickStep) * tickStep; y <= y1; y += tickStep) if (px(y) > 18 && px(y) < 82) ticks.push(y);
    // 災害の名札（線は全部引く。重なる名札は、描いたあと bindChart で省く）
    const labs = marks.map((m) => ({ m, x: px(m.y), show: true }));
    const al = (x) => (x < 12 ? 'al-l' : x > 88 ? 'al-r' : '');
    const short = (n) => (n.length > 9 ? `${n.slice(0, 9)}…` : n);
    const first = ser[0], last = ser[ser.length - 1];
    return `<div class="pc">
      <p class="vh">${esc(price.kind)}の住宅地の価格のグラフ：${first.y}年 1㎡あたり${first.v.toLocaleString()}円から、${last.y}年 ${last.v.toLocaleString()}円。${marks.length ? `災害の年${marks.length}つを縦の線で示しています。` : 'この間の災害の記録はありません。'}各年の数字は下の「数字で見る」にあります。</p>
      <div class="pc-labs" aria-hidden="true">${labs.filter((l) => l.show).map(({ m, x }) => `<span class="pc-lab ${al(x)}" style="left:${x.toFixed(2)}%;--c:${KIND_COLOR[m.kind] || KIND_COLOR.その他}"><b>${m.y}</b>${esc(short(m.name))}</span>`).join('')}</div>
      <div class="pc-plot" tabindex="0" data-lo="${yLo}" data-hi="${yHi}" aria-label="グラフの上を指でなぞると、各年の価格が出ます。左右の矢印キーでも動かせます">
        <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true"><path class="pc-area" d="${area}"/></svg>
        ${grid.map((v, i) => `<div class="pc-g" style="top:${py(v).toFixed(2)}%"><span>${man(v)}${i === grid.length - 1 ? '/㎡' : ''}</span></div>`).join('')}
        ${labs.map(({ m, x }) => `<i class="pc-ev${m.here ? ' here' : ''}" style="left:${x.toFixed(2)}%;--c:${KIND_COLOR[m.kind] || KIND_COLOR.その他}"></i>`).join('')}
        <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true"><path class="pc-line" d="${line}"/></svg>
        <span class="pc-end" style="left:${px(last.y).toFixed(2)}%;top:${py(last.v).toFixed(2)}%"></span>
        <span class="pc-endlab" style="top:${py(last.v).toFixed(2)}%">${man(last.v)}</span>
        <i class="pc-x" hidden></i><i class="pc-dot" hidden></i><div class="pc-tip" hidden></div>
      </div>
      <div class="pc-ticks" aria-hidden="true"><span class="al-l" style="left:0">${y0}</span>${ticks.map((t) => `<span style="left:${px(t).toFixed(2)}%">${t}</span>`).join('')}<span class="al-r" style="left:100%">${y1}</span></div>
    </div>`;
  }

  // 指・マウスで年をなぞると、その年の価格と災害が出る
  function bindChart(box, ser, marks) {
    const plot = box.querySelector('.pc-plot');
    if (!plot || ser.length < 2) return;
    // 名札が重なったら、新しい年（右）を残す。省いた災害も、線となぞったときの表示には出る
    const fit = () => {
      const ls = [...box.querySelectorAll('.pc-lab')];
      ls.forEach((l) => { l.hidden = false; });
      let edge = Infinity;
      for (const l of ls.reverse()) {
        const r = l.getBoundingClientRect();
        if (r.right + 6 > edge) { l.hidden = true; continue; }
        edge = r.left;
      }
    };
    fit();
    if (window.ResizeObserver) new ResizeObserver(fit).observe(plot);
    const x = plot.querySelector('.pc-x'), dot = plot.querySelector('.pc-dot'), tip = plot.querySelector('.pc-tip');
    const y0 = ser[0].y, y1 = ser[ser.length - 1].y;
    const lo = +plot.dataset.lo, hi = +plot.dataset.hi;
    let idx = ser.length - 1;
    const show = (i) => {
      idx = Math.max(0, Math.min(ser.length - 1, i));
      const s = ser[idx], prev = ser[idx - 1];
      const left = ((s.y - y0) / Math.max(1, y1 - y0)) * 100;
      const top = (1 - (s.v - lo) / (hi - lo)) * 100;
      x.style.left = `${left}%`; dot.style.left = `${left}%`; dot.style.top = `${top}%`;
      const ev = marks.filter((m) => m.y === s.y);
      tip.innerHTML = `<b>${s.y}年</b>${s.v.toLocaleString()}円/㎡${prev ? `<small>前年比 ${pctTxt(((s.v - prev.v) / prev.v) * 100)}</small>` : ''}${ev.map((m) => `<em style="--c:${KIND_COLOR[m.kind] || KIND_COLOR.その他}">${esc(m.name)}</em>`).join('')}`;
      tip.classList.toggle('flip', left > 60);
      tip.style.left = `${left}%`;
      x.hidden = dot.hidden = tip.hidden = false;
    };
    const hide = () => { x.hidden = dot.hidden = tip.hidden = true; };
    const at = (e) => {
      const r = plot.getBoundingClientRect();
      const yr = y0 + ((e.clientX - r.left) / r.width) * (y1 - y0);
      show(ser.reduce((b, s, i) => (Math.abs(s.y - yr) < Math.abs(ser[b].y - yr) ? i : b), 0));
    };
    plot.addEventListener('pointermove', at);
    plot.addEventListener('pointerdown', at);
    plot.addEventListener('pointerleave', hide);
    plot.addEventListener('focus', () => show(idx));
    plot.addEventListener('blur', hide);
    plot.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); show(idx + (e.key === 'ArrowRight' ? 1 : -1)); }
    });
  }

  // ---------- 昔と今の写真（境目を動かして見比べる） ----------
  function mosaic(layer, ext, la, lo, z, W, H) {
    const t = tileXY(la, lo, z);
    const left = t.xf * 256 - W / 2, top = t.yf * 256 - H / 2;
    let h = '';
    for (let x = Math.floor(left / 256); x <= Math.floor((left + W) / 256); x++) {
      for (let y = Math.floor(top / 256); y <= Math.floor((top + H) / 256); y++) {
        h += `<img src="${CJ}${layer}/${z}/${x}/${y}.${ext}" alt="" style="left:${(((x * 256 - left) / W) * 100).toFixed(3)}%;top:${(((y * 256 - top) / H) * 100).toFixed(3)}%;width:${((256 / W) * 100).toFixed(3)}%;height:${((256 / H) * 100).toFixed(3)}%" onerror="this.style.visibility='hidden'">`;
      }
    }
    return h;
  }
  function baSlider(la, lo) {
    const z = 17, W = 600, H = 400;
    return `<div class="ba" style="--p:50%">
      <div class="ba-layer new">${mosaic('seamlessphoto', 'jpg', la, lo, z, W, H)}</div>
      <div class="ba-layer old" data-era="old10">${mosaic('ort_old10', 'png', la, lo, z, W, H)}</div>
      <div class="ba-layer old" data-era="usa" hidden>${mosaic('ort_USA10', 'png', la, lo, z, W, H)}</div>
      <span class="ba-pin" aria-hidden="true"></span>
      <span class="ba-tag l">1961〜69年</span><span class="ba-tag r">いま</span>
      <span class="ba-handle" aria-hidden="true"></span>
      <input type="range" min="0" max="100" value="50" aria-label="昔と今の写真の境目">
    </div>
    <div class="era-row"><span class="fine">境目を左右に動かして見比べる。＋が地点</span>
      <div class="seg era" role="group" aria-label="昔の写真の年代"><button type="button" data-era="old10" aria-pressed="true">1961〜69年</button><button type="button" data-era="usa" aria-pressed="false">1945〜50年</button></div>
    </div>`;
  }

  // ---------- 浸水の深さを、家と人の絵で ----------
  function houseSvg(h, sed) {
    const G = 120, k = 8.6;
    const y = (m) => (G - m * k).toFixed(1);
    let water = '';
    if (h) {
      const lo = h.max == null ? 0.8 : h.min, hi = h.max == null ? 0.8 : Math.min(h.max, 14);
      water = `<rect x="0" y="${y(hi)}" width="132" height="${(Math.min(hi, 14) * k).toFixed(1)}" class="w-band"/>
        <rect x="0" y="${y(lo)}" width="132" height="${(lo * k).toFixed(1)}" class="w-solid"/>
        <line x1="0" x2="132" y1="${y(hi)}" y2="${y(hi)}" class="w-top"/>`;
    }
    return `<svg class="house" viewBox="0 0 132 124" role="img" aria-label="${h ? `浸水の深さ ${esc(h.label)} の目安` : sed ? '裏の斜面から土砂が来るおそれ' : '浸水の想定なし'}">
      ${sed ? `<path d="M132 ${G}V18C120 22 112 40 104 60C100 72 100 ${G - 20} 100 ${G}Z" class="h-slope"/><path d="M118 40l-6 10m2 8-7 9" class="h-slide"/>` : ''}
      <path d="M38 ${y(6.4)}V${G}h58V${y(6.4)}" class="h-body"/>
      <path d="M33 ${y(6.4)}L67 ${y(9)}L101 ${y(6.4)}" class="h-roof"/>
      <line x1="38" x2="96" y1="${y(3.3)}" y2="${y(3.3)}" class="h-floor"/>
      <rect x="45" y="${y(5.5)}" width="14" height="11" rx="1" class="h-win"/><rect x="75" y="${y(5.5)}" width="14" height="11" rx="1" class="h-win"/>
      <rect x="45" y="${y(2.4)}" width="14" height="11" rx="1" class="h-win"/><rect x="74" y="${y(2.2)}" width="13" height="${(2.2 * k).toFixed(1)}" rx="1" class="h-win"/>
      <circle cx="17" cy="${y(1.52)}" r="2.6" class="h-man"/><path d="M17 ${y(1.3)}V${y(0.75)}M17 ${y(0.75)}l-3 ${(0.75 * k).toFixed(1)}M17 ${y(0.75)}l3 ${(0.75 * k).toFixed(1)}M12.5 ${y(1.1)}h9" class="h-man-l"/>
      ${water}
      ${h ? `<path d="M38 ${y(6.4)}V${G}h58V${y(6.4)}M33 ${y(6.4)}L67 ${y(9)}L101 ${y(6.4)}" class="h-ghost"/>` : ''}
      <line x1="0" x2="132" y1="${G}" y2="${G}" class="h-ground"/>
    </svg>`;
  }

  // ---------- 確かめること（短い一言＋理由） ----------
  function buildChecks({ stones, lastEv, sh0 }) {
    const { haz, lf } = state;
    const t = [];
    t.push({ t: '重要事項説明で、ハザードマップの説明を受ける', why: '2020年から義務。ただし「過去の災害」は説明の項目にありません' });
    if (haz.flood) {
      t.push(haz.flood.max == null || haz.flood.max > 3
        ? { t: '寝室が浸水しない高さにあるか', why: `洪水で最大${esc(haz.flood.label)}の想定。早めの避難を前提に` }
        : { t: '火災保険に「水災」の補償を付けるか', why: `洪水で最大${esc(haz.flood.label)}の想定（${haz.flood.max <= 0.5 ? '床下浸水ほど' : '床上浸水'}）` });
    }
    if (haz.hanran) t.push({ t: '木造なら、早めの立ち退き避難を前提に', why: '家屋倒壊等氾濫想定区域（家が流されるおそれ）' });
    if (haz.sed.length) t.push({ t: '斜面側の部屋の使い方を決めておく', why: '土砂災害警戒区域（重要事項説明の対象）' });
    if (haz.tsunami) t.push({ t: '高台まで実際に歩いて、何分かを測る', why: `津波で最大${esc(haz.tsunami.label)}の想定` });
    if (haz.takashio) t.push({ t: '台風の前に、どこへ移るかを決めておく', why: `高潮で最大${esc(haz.takashio.label)}の想定（広域避難を含む）` });
    const lands = [lf.art, lf.nat].filter(Boolean).map((x) => nrm(x.name));
    if (lands.some((n) => /旧河道|後背低地|旧水部|干拓地|盛土地|落堀|低地/.test(n)) || lf.swale) {
      t.push({ t: '地盤調査と、基礎のつくりの記録を見せてもらう', why: `地盤が軟らかいおそれ（${esc(lands.join('・') || '明治期は低湿地')}）` });
    }
    if (lands.some((n) => /山麓堆積|扇状地|地すべり|崖/.test(n))) t.push({ t: '内見で、裏山や沢の様子を自分の目で見る', why: `山からの土砂や水が来やすい地形（${esc(lands.join('・'))}）` });
    if (stones.length) {
      const s0 = stones[0];
      t.push(lastEv && NOW - lastEv.y <= 60
        ? { t: `近くの碑「${esc(s0.n)}」を訪ね、地元の人に話を聞く`, why: `${fmtDist(s0.d)}先。${lastEv.y}年のとき、この辺りはどうだったか` }
        : { t: `近くの碑「${esc(s0.n)}」を訪ね、碑文を読む`, why: `${fmtDist(s0.d)}先。当時を知る人は少ないので、郷土資料館の記録も` });
    } else {
      t.push({ t: '地元の人に「水が出たことはあるか」を聞く', why: '碑がなくても、記録が残っていないだけのことがあります' });
    }
    if (sh0) t.push({ t: `避難先まで、実際に歩いてみる`, why: `${esc(sh0.n)}・徒歩約${walk(sh0.d)}分` });
    return t.slice(0, 7);
  }

  // ---------- 入力 ----------
  map.on('click', (e) => pick(e.latlng.lat, e.latlng.lng, { keepView: true }));
  document.querySelectorAll('.samples button').forEach((b) => (b.onclick = () => {
    const [la, lo] = b.dataset.ll.split(',').map(Number);
    pick(la, lo, { name: b.dataset.n });
  }));
  $('#search').addEventListener('submit', async (e) => {
    e.preventDefault();
    const q = $('#q').value.trim();
    if (!q) return;
    try {
      const r = await fetch(`https://msearch.gsi.go.jp/address-search/AddressSearch?q=${encodeURIComponent(q)}`);
      const list = await r.json();
      const hit = list[0];
      if (!hit) { $('#q').value = ''; $('#q').placeholder = '見つかりませんでした。市区町村名から入れてください'; return; }
      const [lo, la] = hit.geometry.coordinates;
      pick(la, lo, { name: hit.properties.title });
    } catch {
      $('#q').placeholder = '住所検索に接続できませんでした。地図をタップしてください';
    }
  });
  $('#locate').onclick = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition((p) => pick(p.coords.latitude, p.coords.longitude), () => {
      $('#q').placeholder = '現在地を取得できませんでした';
    }, { enableHighAccuracy: true, timeout: 8000 });
  };

  function fromHash() {
    const m = location.hash.match(/^#(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
    if (m && (!state.here || state.here.la !== +m[1] || state.here.lo !== +m[2])) pick(+m[1], +m[2]);
  }
  window.addEventListener('hashchange', fromHash);
  if (/^#-?\d/.test(location.hash)) fromHash();
  else pick(35.68339, 139.84018, { sample: true, name: '東京都江東区東砂' });
})();
