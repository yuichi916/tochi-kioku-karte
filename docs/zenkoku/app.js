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
    { rgb: [247, 245, 169], label: '0.5m未満', lv: 1, max: 0.5 },
    { rgb: [255, 216, 192], label: '0.5〜3m', lv: 2, max: 3 },
    { rgb: [255, 183, 183], label: '3〜5m', lv: 3, max: 5 },
    { rgb: [255, 145, 145], label: '5〜10m', lv: 3, max: 10 },
    { rgb: [242, 133, 201], label: '10〜20m', lv: 3, max: 20 },
    { rgb: [220, 122, 220], label: '20m以上', lv: 3, max: 99 },
  ];
  const KIND_COLOR = { 洪水: '#2b6cb0', 土砂災害: '#8a5a2b', 地震: '#7a4fa0', 津波: '#1d3f8f', 高潮: '#1f8a8a', 火山災害: '#b8322a', その他: '#6b7780' };
  const SH_KIND = { 1: '洪水', 2: '土砂災害', 3: '高潮', 4: '地震', 5: '津波', 6: '大規模な火事', 7: '内水氾濫', 8: '火山' };
  const WALK = 80; // m/分（不動産の表示規約の目安）
  const VER = '20261205a';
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
  const kindOf = (s) => (String(s || '').split(/[,、・\s]/).find(Boolean) || 'その他');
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
    }).map((e, i, arr) => ({ ...e, kind: kl.length === arr.length ? kl[i] : (kl[0] || 'その他') }));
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
    out.innerHTML = '<p class="k-label">カルテを作っています…（伝承碑・地形・ハザードを読み込み中）</p>';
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

  function render() {
    const { here, radius, haz, lf } = state;
    if (ring) ring.remove();
    ring = L.circle([here.la, here.lo], { radius, color: '#1f5f7a', weight: 1.5, fill: false, dashArray: '4 4', interactive: false }).addTo(map);

    const loreAll = state.lore || [];
    const stones = loreAll.filter((s) => s.d <= radius);
    const nearest = loreAll[0];
    const events = loreEvents(stones);
    const dated = events.filter((e) => e.y).sort((a, b) => a.y - b.y);
    const lastEv = dated[dated.length - 1];
    const gap = dated.length >= 2 ? maxGap(dated) : null;
    const shList = state.shel || [];
    const sh0 = shList[0];
    const shKindName = SH_KIND[state.shKind];

    // 所見カード
    const F = [];
    F.push({ t: `半径${fmtDist(radius)}の自然災害伝承碑`, lv: stones.length >= 3 ? 2 : stones.length ? 1 : 0, v: `${stones.length}基・${events.length}つの災害`,
      n: lastEv ? `最後の記録は${lastEv.y}年（${NOW - lastEv.y}年前）` : nearest ? `いちばん近い碑まで ${fmtDist(nearest.d)}` : (state.lore ? '' : '読み込めませんでした') });
    const nat = lf.nat, art = lf.art;
    F.push({ t: '土地の成り立ち（地形分類）', lv: lfLevel((art && art.name) || (nat && nat.name)), v: [nat && nat.name, art && art.name].filter(Boolean).join('＋') || (lf.err ? '判定できませんでした' : '詳しい分類なし'),
      n: lf.swale ? '明治期の地図では低湿地' : (nat || art ? '国土地理院の地形分類' : '主な平野部以外は詳しい分類がありません') });
    F.push({ t: '洪水の浸水想定（最大規模）', lv: haz.flood ? haz.flood.lv : haz.err ? 'x' : 0, v: haz.flood ? haz.flood.label : haz.err ? '判定できませんでした' : '想定区域の外',
      n: haz.flood ? (haz.flood.max > 3 ? '2階の床まで届く深さ' : haz.flood.max > 0.5 ? '1階の床上まで届く深さ' : haz.flood.max ? '床下〜くるぶし程度' : '') : '国・都道府県の管理河川の想定' });
    if (haz.hanran) F.push({ t: '家屋倒壊等氾濫想定区域', lv: 3, v: '区域の中', n: '堤防が切れると、木造の家が流されるおそれ' });
    F.push(haz.sed.length
      ? { t: '土砂災害警戒区域', lv: haz.sed.some((s) => s.special) ? 3 : 2, v: haz.sed.some((s) => s.special) ? '特別警戒区域の中' : '警戒区域の中', n: haz.sed.map((s) => s.name + (s.special ? '（特別）' : '')).join('・') }
      : { t: '土砂災害警戒区域', lv: haz.err ? 'x' : 0, v: haz.err ? '判定できませんでした' : '区域の外', n: '地図タイルでの地点判定' });
    if (haz.tsunami) F.push({ t: '津波の浸水想定', lv: Math.max(2, haz.tsunami.lv), v: haz.tsunami.label, n: '都道府県の津波浸水想定' });
    if (haz.takashio) F.push({ t: '高潮の浸水想定（最大規模）', lv: haz.takashio.lv, v: haz.takashio.label, n: '都道府県の高潮浸水想定' });
    if (sh0) F.push({ t: `${shKindName}に対応した避難場所まで`, lv: sh0.d <= 1000 ? 0 : sh0.d <= 2000 ? 1 : 2, v: fmtDist(sh0.d), n: `${sh0.n}・徒歩約${Math.max(1, Math.round(sh0.d / WALK))}分（直線）` });
    else F.push({ t: '避難場所', lv: 'x', v: '読み込めませんでした', n: '市区町村のハザードマップで確認してください' });

    const summary = buildSummary({ stones, events, dated, lastEv, gap, nearest });
    const checks = buildChecks({ stones, lastEv, sh0 });
    const today = new Date();
    const dstr = `${today.getFullYear()}年${today.getMonth() + 1}月${today.getDate()}日`;
    const SRC = (t) => `<span class="src">${t}</span>`;
    const muniName = (state.place.match(/^.+?[都道府県](.+?[市区町村])/) || [])[1] || '市区町村';

    $('#result').innerHTML = `
      ${state.sample ? `<p class="sample-note">例として<strong>${esc(state.place)}</strong>のカルテを表示しています。住所を入れるか地図をタップすると、あなたが住む（住もうとしている）場所のカルテになります。</p>` : ''}
      <div class="k-head">
        <div>
          <div class="k-label">土地の記憶カルテ　全国版</div>
          <p class="k-place">${esc(state.place)}</p>
          <div class="k-meta">北緯 ${here.la.toFixed(5)}／東経 ${here.lo.toFixed(5)}・作成 ${dstr}</div>
        </div>
        <div class="k-actions">
          <button type="button" id="b-print">印刷する</button>
          <button type="button" id="b-copy">リンクをコピー</button>
        </div>
      </div>
      <div class="radius" role="group" aria-label="碑を探す範囲">碑を探す範囲：
        ${[2000, 5000, 10000].map((r) => `<button type="button" data-r="${r}" aria-pressed="${r === radius}">${fmtDist(r)}</button>`).join('')}
      </div>
      <p class="summary">${summary}</p>

      <section class="sec">
        <h2>この土地の記憶 <span class="cnt">半径${fmtDist(radius)}・伝承碑${stones.length}基</span>${SRC('国土地理院 自然災害伝承碑')}</h2>
        ${stones.length ? `
          <div class="gapbox">
            <div class="gap-n"><span>最後の記録から</span><b>${lastEv ? NOW - lastEv.y : '—'}</b><span>年</span></div>
            <p>${lastEv ? `この近くの碑が伝える最後の災害は、<strong>${lastEv.y}年（${wareki(lastEv.y)}）の「${esc(lastEv.name)}」</strong>です。` : '碑が伝える災害の年が分かりません。'}
            ${gap && gap.gap >= 20 ? `記録と記録のあいだは、最も長くて<strong>${gap.gap}年</strong>あいていました（${gap.a.y}年→${gap.b.y}年）。` : ''}
            ${lastEv && NOW - lastEv.y >= 50 ? '50年をこえると、そのときのことを覚えている人はわずかになります。碑は、その空白を埋めるために建てられています。' : ''}</p>
          </div>
          ${timeline(dated, gap)}
          <ul class="list" id="lore-list">${stones.map((s, i) => loreItem(s, i)).join('')}</ul>
          ${stones.length > 4 ? `<button type="button" class="more" id="lore-more">ほかの碑も見る（あと${stones.length - 4}基）</button>` : ''}`
          : `<p class="lead">${state.lore ? `この範囲に自然災害伝承碑はありません。${nearest ? `いちばん近い碑は ${fmtDist(nearest.d)} 先の「${esc(nearest.n)}」（${esc(nearest.evs.map((e) => e.name + (e.y ? `・${e.y}年` : '')).join('、'))}）です。` : ''}碑がないことは、災害がなかったことを意味しません。記録が残っていない、または碑が登録されていないだけのこともあります。` : '伝承碑のデータを読み込めませんでした。'}</p>`}
      </section>

      <section class="sec">
        <h2>土地の成り立ち ${SRC('国土地理院 地形分類')}</h2>
        ${nat || art ? [nat, art].filter(Boolean).map((x) => `<div class="lf"><div class="lf-name">${esc(x.name)}</div>
          <p><span class="lf-k">成り立ち</span>${esc(x.origin)}</p><p><span class="lf-k">この地形の災害リスク</span>${esc(x.risk)}</p></div>`).join('')
          : `<p class="lead">${lf.err ? '地形分類を読み込めませんでした。' : 'この地点には詳しい地形分類（主な平野部で整備）がありません。'}</p>`}
        ${lf.swale ? '<p class="sub-note"><strong>明治期の地図では、この場所は低湿地（田・湿地・水部など）でした。</strong>液状化と関係が深いとされる土地です。</p>' : ''}
        <p class="sub-note">地形分類の説明は、その地形の一般的なリスクです。この地点だけのリスクを示すものではありません。</p>
        <h3 class="h3">昔の写真と今の写真 <span class="cnt">地点は中央の＋</span></h3>
        <div class="minis">
          <figure>${mini('ort_USA10', 'png', here.la, here.lo)}<figcaption>1945〜50年ごろ</figcaption></figure>
          <figure>${mini('ort_old10', 'png', here.la, here.lo)}<figcaption>1961〜69年ごろ</figcaption></figure>
          <figure>${mini('seamlessphoto', 'jpg', here.la, here.lo)}<figcaption>最新</figcaption></figure>
        </div>
        <p class="sub-note">田や川・池だった場所に家が建っていないか、見比べてください。撮影の年は場所によって違い、写真のない地域もあります。${SRC('国土地理院 空中写真')}</p>
      </section>

      <section class="sec">
        <h2>いまの想定と距離 ${SRC('重ねるハザードマップ')}</h2>
        <div class="findings">
          ${F.map((f) => `<div class="find" data-lv="${f.lv}"><span class="stripe"></span><div><h3>${esc(f.t)}</h3><div class="v">${esc(f.v)}</div><div class="n">${esc(f.n)}</div></div></div>`).join('')}
        </div>
      </section>

      <section class="sec">
        <h2>避難先の候補 <span class="cnt">${shKindName}に対応した指定緊急避難場所</span>${SRC('国土地理院')}</h2>
        <p class="lead">市区町村が災害の種類ごとに指定している避難場所です。開設の状況は市区町村の発表で確かめてください。</p>
        ${state.shelBy.length > 1 ? `<ul class="sh-by">${state.shelBy.map(({ k, list }) => `<li><b>${SH_KIND[k]}に対応</b>：${list[0] && list[0].d <= 5000 ? `${esc(list[0].n)}（${fmtDist(list[0].d)}・徒歩約${Math.max(1, Math.round(list[0].d / WALK))}分）` : '5km以内にありません'}</li>`).join('')}</ul>` : ''}
        ${!sh0 || sh0.d > 3000 ? `<p class="sub-note warn">3km以内に、${shKindName}に対応した避難場所がありません。浸水が深い低地などでは、市区町村が「広域避難」（浸水しない地域へ早めに移る）や、近くの頑丈な建物の上の階への避難を案内していることがあります。${esc(muniName)}のハザードマップで確かめてください。</p>` : ''}
        ${shList.length ? `<ul class="list">${shList.slice(0, 3).map((s) => `<li class="item plain"><div class="badge">${fmtDist(s.d)}</div><div>
          <div class="tt">${esc(s.n)}</div><div class="cm">${esc(s.a)}</div>
          <div class="chips">${s.f.map((k) => `<span class="chip${k === state.shKind ? ' chip-on' : ''}">${SH_KIND[k]}</span>`).join('')}</div>
          <div class="dist">徒歩約${Math.max(1, Math.round(s.d / WALK))}分（直線距離から）</div></div></li>`).join('')}</ul>`
          : '<p class="lead">避難場所のデータを読み込めませんでした。</p>'}
      </section>

      <section class="sec">
        <h2>住まいを決める前に確かめること <span class="cnt">内見・重要事項説明のときに</span></h2>
        <ul class="todo">${checks.map((t, i) => `<li><input type="checkbox" id="chk-${i}"><label for="chk-${i}">${t}</label></li>`).join('')}</ul>
      </section>

      <section class="sec next-data">
        <h2>不動産情報ライブラリとつなぐ <span class="cnt">次の段階（API利用登録のあと）</span></h2>
        <p class="lead">国土交通省「不動産情報ライブラリ」のAPIで、次の情報を同じカルテに入れます。国土調査の<b>災害履歴</b>（公的な記録）と伝承碑（地域の記憶）を、<b>取引価格・地価の推移</b>と同じ年表に並べ、「災害のあと価格はどう動き、記憶が薄れると戻るのか」まで見られるようにします。</p>
        <ul class="plan">
          <li><b>過去</b>：国土調査（災害履歴）XST001 … 浸水域・堤防決壊・がけ崩れ・土石流・液状化・津波浸水域を、年月日と資料名つきで</li>
          <li><b>価格</b>：不動産価格（取引価格・成約価格）XIT001／XPT001、地価公示・地価調査 XPT002</li>
          <li><b>地盤</b>：地形区分に基づく液状化の発生傾向図 XKT025、大規模盛土造成地マップ XKT020</li>
          <li><b>いまの想定</b>：洪水 XKT026・高潮 XKT027・津波 XKT028・土砂 XKT029・内水 XKT032、災害危険区域 XKT016</li>
          <li><b>暮らし</b>：小学校区 XKT004・医療機関 XKT010・将来推計人口250mメッシュ XKT013</li>
        </ul>
        <a class="next-btn ghost" href="https://www.reinfolib.mlit.go.jp/" target="_blank" rel="noopener">不動産情報ライブラリで価格を見る</a>
      </section>

      <p class="note">このカルテは公開データからの目安です。区域の正式な指定、避難所の開設、避難情報は、${esc(muniName)}のハザードマップと発表で確認してください。浸水・土砂・津波・高潮の判定は、国土地理院「重ねるハザードマップ」のタイルを地点で読み取ったものです。
      <a href="https://disaportal.gsi.go.jp/maps/?ll=${here.la},${here.lo}&z=16&base=pale&vs=c1j0l0u0" target="_blank" rel="noopener">重ねるハザードマップで確かめる</a></p>`;

    $('#b-print').onclick = () => window.print();
    $('#b-copy').onclick = async (e) => {
      try { await navigator.clipboard.writeText(location.href); e.target.textContent = 'コピーしました'; } catch { e.target.textContent = location.href; }
    };
    document.querySelectorAll('.radius button').forEach((b) => (b.onclick = () => { state.radius = +b.dataset.r; render(); }));
    const more = $('#lore-more');
    if (more) more.onclick = () => { document.querySelectorAll('#lore-list .item[hidden]').forEach((x) => (x.hidden = false)); more.remove(); };
    document.querySelectorAll('.goto').forEach((b) => (b.onclick = () => {
      const la = +b.dataset.la, lo = +b.dataset.lo;
      map.flyTo([la, lo], 16, { duration: 0.8 });
      if (isMobile()) $('.map-wrap').scrollIntoView({ behavior: 'smooth' });
    }));
  }

  function loreItem(s, i) {
    const ys = s.evs.filter((e) => e.y);
    const top = ys.length ? ys[ys.length - 1].y : s.ly;
    const txt = s.info;
    return `<li class="item lore"${i >= 4 ? ' hidden' : ''}><div class="yr" style="color:${KIND_COLOR[s.kind] || KIND_COLOR.その他}">${top || '—'}<small>${esc(wareki(top))}</small></div><div>
      <div class="tt">${esc(s.n)}</div>
      <div class="chips"><span class="chip kind" style="--k:${KIND_COLOR[s.kind] || KIND_COLOR.その他}">${esc(s.kinds || s.kind)}</span>
        ${s.evs.map((e) => `<span class="chip">${esc(e.name)}${e.y ? `・${e.y}年` : ''}</span>`).join('')}</div>
      <div class="lore-body">${s.img ? `<a class="lore-img" href="${esc(s.img)}" target="_blank" rel="noopener"><img src="${esc(s.img)}" alt="${esc(s.n)}の写真" loading="lazy"></a>` : ''}
        <div class="cm">${txt.length > 150 ? `<details><summary>${esc(txt.slice(0, 150))}…</summary>${esc(txt.slice(150)).replace(/\n/g, '<br>')}</details>` : esc(txt).replace(/\n/g, '<br>')}</div></div>
      <div class="dist">${fmtDist(s.d)}・${esc(s.a)}${s.ly ? `・${s.ly}年建立` : ''}
        <button type="button" class="goto" data-la="${s.la}" data-lo="${s.lo}">地図で見る</button></div></div></li>`;
  }

  // ---------- 年表 ----------
  function timeline(dated, gap) {
    if (!dated.length) return '';
    const minY = Math.min(...dated.map((e) => e.y));
    const y0 = Math.min(1900, Math.floor(minY / 50) * 50), y1 = NOW;
    const W = 380, X0 = 22, X1 = W - 22;
    const x = (y) => X0 + ((y - y0) / (y1 - y0)) * (X1 - X0);
    const step = y1 - y0 > 200 ? 100 : 50;
    const ticks = [];
    for (let y = Math.ceil(y0 / step) * step; y <= y1; y += step) ticks.push(y);
    const dots = dated.map((e) => `<g><title>${e.y}年 ${esc(e.name)}（碑${e.stones.length}基）</title><circle cx="${x(e.y).toFixed(1)}" cy="34" r="${Math.min(10, 4 + Math.sqrt(e.stones.length) * 2).toFixed(1)}" fill="${KIND_COLOR[e.kind] || KIND_COLOR.その他}" class="tl-dot2"/></g>`).join('');
    const gp = gap && gap.gap >= 20 ? `<line x1="${x(gap.a.y)}" x2="${x(gap.b.y)}" y1="58" y2="58" class="tl-gap"/><text x="${(x(gap.a.y) + x(gap.b.y)) / 2}" y="72" class="tl-gaptext" text-anchor="middle">${gap.gap}年の空白</text>` : '';
    const last = dated[dated.length - 1];
    const sinceLine = NOW - last.y >= 10 ? `<line x1="${x(last.y)}" x2="${x(y1)}" y1="46" y2="46" class="tl-since"/><text x="${(x(last.y) + x(y1)) / 2}" y="20" class="tl-sincetext" text-anchor="middle">いまの空白 ${NOW - last.y}年</text>` : '';
    return `<figure class="timeline" aria-label="碑が伝える災害の年表"><svg viewBox="0 0 ${W} 100" role="img">
      <line x1="${X0}" x2="${X1}" y1="34" y2="34" class="tl-axis"/>
      ${ticks.map((t) => `<line x1="${x(t)}" x2="${x(t)}" y1="30" y2="38" class="tl-axis"/><text x="${x(t)}" y="96" text-anchor="middle" class="tl-tick">${t}</text>`).join('')}
      <line x1="${x(y1)}" x2="${x(y1)}" y1="14" y2="44" class="tl-now"/><text x="${x(y1)}" y="10" text-anchor="end" class="tl-tick">今</text>
      ${gp}${sinceLine}${dots}
    </svg><figcaption>●は碑が伝える災害（色は種類、大きさは碑の数）。</figcaption></figure>`;
  }

  // ---------- 昔と今の写真（地点のまわりをタイルで切り出す） ----------
  function mini(layer, ext, la, lo, z = 16, S = 180) {
    const t = tileXY(la, lo, z);
    const cx = t.xf * 256, cy = t.yf * 256, left = cx - S / 2, top = cy - S / 2;
    let h = '';
    for (let x = Math.floor(left / 256); x <= Math.floor((left + S) / 256); x++) {
      for (let y = Math.floor(top / 256); y <= Math.floor((top + S) / 256); y++) {
        h += `<img src="${CJ}${layer}/${z}/${x}/${y}.${ext}" style="left:${(x * 256 - left).toFixed(0)}px;top:${(y * 256 - top).toFixed(0)}px" alt="" onerror="this.style.visibility='hidden'">`;
      }
    }
    return `<div class="mini" style="width:${S}px;height:${S}px">${h}<span class="mini-pin" aria-hidden="true"></span></div>`;
  }

  // ---------- 所見のまとめ（平易な文章） ----------
  function buildSummary({ stones, events, dated, lastEv, gap, nearest }) {
    const { haz, lf, radius } = state;
    const s = [];
    const land = (lf.art && lf.art.name) || (lf.nat && lf.nat.name);
    if (land) s.push(`この土地は「<strong>${esc(land)}</strong>」です。国土地理院の説明では「${esc((lf.art || lf.nat).risk.split('。')[0])}」とされる地形です。`);
    if (lf.swale) s.push('明治期の地図では低湿地でした。');
    const r = [];
    if (haz.flood) r.push(`川があふれると<strong>最大${haz.flood.label}</strong>浸水`);
    if (haz.hanran) r.push('堤防が切れたときに<strong>家が流されるおそれのある区域</strong>');
    if (haz.sed.length) r.push(`<strong>土砂災害${haz.sed.some((x) => x.special) ? '特別' : ''}警戒区域</strong>（${haz.sed.map((x) => x.name).join('・')}）`);
    if (haz.tsunami) r.push(`津波で<strong>最大${haz.tsunami.label}</strong>浸水`);
    if (haz.takashio) r.push(`高潮で<strong>最大${haz.takashio.label}</strong>浸水`);
    if (r.length) s.push(`いまの想定では、${r.join('、')}の場所です。`);
    else if (!haz.err) s.push('洪水・土砂・津波・高潮の想定区域には入っていません。');
    if (dated.length >= 2) {
      s.push(`半径${fmtDist(radius)}の伝承碑${stones.length}基は、${dated[0].y}年の「${esc(dated[0].name)}」から${lastEv.y}年の「${esc(lastEv.name)}」まで、<strong>${events.length}つの災害</strong>を伝えています。`);
      if (gap && gap.gap >= 50) s.push(`${gap.a.y}年から${gap.b.y}年までの<strong>${gap.gap}年間</strong>は記録がなく、その空白のあとに「${esc(gap.b.name)}」が起きています。`);
      s.push(`最後の記録から<strong>${NOW - lastEv.y}年</strong>がたちました。`);
    } else if (dated.length === 1) {
      s.push(`半径${fmtDist(radius)}の伝承碑は、${lastEv.y}年の「${esc(lastEv.name)}」を伝えています（${NOW - lastEv.y}年前）。`);
    } else if (state.lore && !stones.length) {
      s.push(`半径${fmtDist(radius)}に伝承碑はありません${nearest ? `（いちばん近い碑は${fmtDist(nearest.d)}先）` : ''}。碑がないことは、災害がなかったことを意味しません。`);
    }
    const high = haz.sed.length || haz.hanran || haz.tsunami || (haz.flood && haz.flood.lv >= 2) || (haz.takashio && haz.takashio.lv >= 2);
    s.push(high ? '住まいに選ぶなら、<strong>建物の高さと避難の段取り</strong>まで決めてから契約しましょう。' : '下の「確かめること」を、不動産会社と一緒に確認しましょう。');
    return s.join('');
  }

  function buildChecks({ stones, lastEv, sh0 }) {
    const { haz, lf } = state;
    const t = [];
    t.push('重要事項説明で、水害ハザードマップ（洪水・内水・高潮）上の位置の説明を受ける（2020年8月から義務。ただし、決められた説明の項目に「その土地で過去に起きた災害」は入っていません）');
    if (haz.flood) {
      t.push(haz.flood.max == null || haz.flood.max > 3
        ? '浸水想定が深い場所です。<strong>浸水しない高さに寝室がある間取りか</strong>、立ち退き避難を前提にできるかを確かめる'
        : '床上浸水の想定です。1階の使い方と、<strong>火災保険の「水災」補償</strong>を付けるかを検討する');
    }
    if (haz.hanran) t.push('<strong>家屋倒壊等氾濫想定区域</strong>です。木造なら早めの立ち退き避難が前提。鉄筋コンクリートの上の階も比べる');
    if (haz.sed.length) t.push('<strong>土砂災害警戒区域</strong>です（重要事項説明の対象）。斜面側の部屋の使い方と、雨のときの避難の早さを決めておく');
    if (haz.tsunami) t.push('津波の浸水想定があります。<strong>高台か津波避難ビルまで歩いて何分か</strong>を、実際に歩いて確かめる');
    if (haz.takashio) t.push('高潮の浸水想定があります。台風の前に、どこへ移るか（広域避難を含む）を決めておく');
    const land = [lf.nat, lf.art].filter(Boolean).map((x) => x.name).join('・');
    if (/旧河道|後背低地|旧水部|干拓地|盛土地|落堀/.test(land) || lf.swale) {
      t.push(`地盤が軟らかいおそれ（${esc(land || '明治期の低湿地')}）。<strong>地盤調査・地盤改良の記録</strong>と基礎のつくりを、売主・施工会社に確かめる`);
    }
    if (/盛土地/.test(land)) t.push('盛土の土地です。いつ造成されたかと、自治体の<strong>大規模盛土造成地マップ</strong>を確かめる');
    if (/山麓堆積|扇状地|地すべり|崖/.test(land)) t.push('山からの土砂や水が来やすい地形です。裏山・沢の様子を、内見のときに自分の目で見る');
    if (stones.length) {
      const s0 = stones[0];
      t.push(`いちばん近い碑「${esc(s0.n)}」（${fmtDist(s0.d)}）を訪ねて、碑文を読む。${lastEv && NOW - lastEv.y <= 60
        ? `地元の人や管理会社に、${lastEv.y}年のとき、この辺りがどうだったかを聞いてみる`
        : '当時を知る人はもう少ないので、市区町村の郷土資料館や図書館で当時の記録を見てみる'}`);
    } else {
      t.push('近くに碑がなくても、地元の人や管理会社に「過去に水が出たことはあるか」を聞いてみる');
    }
    if (sh0) t.push(`避難先の候補「${esc(sh0.n)}」まで実際に歩いて、かかる時間と危ない場所を確かめる`);
    t.push('<a href="https://www.reinfolib.mlit.go.jp/" target="_blank" rel="noopener">不動産情報ライブラリ</a>で、周辺の取引価格・地価と液状化の傾向を見る');
    return t;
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
