/* わが家の防災カルテ 広島 — DoboX オープンデータ版 */
(() => {
  'use strict';

  const HAZ = 'https://disaportaldata.gsi.go.jp/raster/';
  const LAYERS = {
    flood: '01_flood_l2_shinsuishin_data',
    doseki: '05_dosekiryukeikaikuiki',
    kyukei: '05_kyukeishakeikaikuiki',
    jisuberi: '05_jisuberikeikaikuiki',
  };
  // 洪水浸水想定（想定最大規模）の凡例色 → 浸水深の区分
  const FLOOD_LEGEND = [
    { rgb: [247, 245, 169], label: '0.5m未満', lv: 1, max: 0.5 },
    { rgb: [255, 216, 192], label: '0.5〜3m', lv: 2, max: 3 },
    { rgb: [255, 183, 183], label: '3〜5m', lv: 3, max: 5 },
    { rgb: [255, 145, 145], label: '5〜10m', lv: 3, max: 10 },
    { rgb: [242, 133, 201], label: '10〜20m', lv: 3, max: 20 },
    { rgb: [220, 122, 220], label: '20m以上', lv: 3, max: 99 },
  ];
  const MUNI = {
    34101: '広島市中区', 34102: '広島市東区', 34103: '広島市南区', 34104: '広島市西区', 34105: '広島市安佐南区', 34106: '広島市安佐北区',
    34107: '広島市安芸区', 34108: '広島市佐伯区', 34202: '呉市', 34203: '竹原市', 34204: '三原市', 34205: '尾道市', 34207: '福山市',
    34208: '府中市', 34209: '三次市', 34210: '庄原市', 34211: '大竹市', 34212: '東広島市', 34213: '廿日市市', 34214: '安芸高田市',
    34215: '江田島市', 34302: '府中町', 34304: '海田町', 34307: '熊野町', 34309: '坂町', 34368: '安芸太田町', 34369: '北広島町',
    34431: '大崎上島町', 34462: '世羅町', 34545: '神石高原町',
  };
  const DATA_VER = '20261129f';
  const WALK = 80; // m/分（不動産の表示規約の目安）

  const state = { data: null, here: null, radius: 1000, place: '', haz: null };
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtDist = (m) => (m < 1000 ? `${Math.round(m / 10) * 10}m` : `${(m / 1000).toFixed(1)}km`);
  const safeUrl = (u) => (/^https:\/\//.test(u || '') ? u : '');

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
    return `明治${y - 1867}年`;
  }

  // ---------- 地図 ----------
  const map = L.map('map', { zoomControl: true, preferCanvas: true }).setView([34.45, 132.6], 10);
  const gsiAttr = '<a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank" rel="noopener">地理院タイル</a>';
  const base = {
    '地理院 淡色地図': L.tileLayer('https://cyberjapandata.gsi.go.jp/xyz/pale/{z}/{x}/{y}.png', { maxZoom: 18, attribution: gsiAttr }),
    '地理院 写真': L.tileLayer('https://cyberjapandata.gsi.go.jp/xyz/seamlessphoto/{z}/{x}/{y}.jpg', { maxZoom: 18, attribution: gsiAttr }),
  };
  base['地理院 淡色地図'].addTo(map);
  const hazAttr = '<a href="https://disaportal.gsi.go.jp/" target="_blank" rel="noopener">重ねるハザードマップ</a>';
  const hz = (k, o) => L.tileLayer(`${HAZ}${LAYERS[k]}/{z}/{x}/{y}.png`, { maxNativeZoom: 17, maxZoom: 18, opacity: o, attribution: hazAttr, errorTileUrl: '' });
  const over = {
    '洪水 浸水想定（想定最大規模）': hz('flood', 0.6),
    '土砂災害警戒区域（土石流）': hz('doseki', 0.65),
    '土砂災害警戒区域（急傾斜地）': hz('kyukei', 0.65),
    '土砂災害警戒区域（地すべり）': hz('jisuberi', 0.65),
  };
  const groups = {
    disasters: L.layerGroup(), tameike: L.layerGroup(), phones: L.layerGroup(), cameras: L.layerGroup(),
  };
  over['過去の土砂災害の記録'] = groups.disasters;
  over['防災重点ため池'] = groups.tameike;
  const shelterLayer = L.layerGroup();
  over['指定緊急避難場所（選んだ地点の近く）'] = shelterLayer;
  over['特設公衆電話の設置施設'] = groups.phones;
  over['ライブカメラ'] = groups.cameras;
  over['土砂災害警戒区域（土石流）'].addTo(map);
  over['土砂災害警戒区域（急傾斜地）'].addTo(map);
  groups.disasters.addTo(map);
  groups.tameike.addTo(map);
  shelterLayer.addTo(map);
  L.control.layers(base, over, { collapsed: true }).addTo(map);

  const COLORS = { disasters: '#c2521f', tameike: '#2b7bb9', phones: '#7a8a93', cameras: '#6b4fa0', shelters: '#2f7d5b' };
  const legend = L.control({ position: 'bottomright' });
  legend.onAdd = () => {
    const d = L.DomUtil.create('div', 'legend');
    d.innerHTML = `<div><i style="background:${COLORS.disasters}"></i>過去の土砂災害の記録</div>
      <div><i style="background:${COLORS.shelters}"></i>指定緊急避難場所</div>
      <div><i style="background:${COLORS.tameike}"></i>防災重点ため池</div>`;
    return d;
  };
  legend.addTo(map);

  let hereMarker = null, ring = null;

  // ---------- データ読み込み ----------
  async function loadData() {
    const names = ['disasters', 'tameike', 'phones', 'cameras'];
    const arr = await Promise.all(names.map((n) => fetch(`data/${n}.json?v=${DATA_VER}`).then((r) => r.json())));
    state.data = Object.fromEntries(names.map((n, i) => [n, arr[i]]));
    for (const d of state.data.disasters) d.k = d.k || 'd';
    const r = L.canvas({ padding: 0.3 });
    for (const d of state.data.disasters) {
      L.circleMarker([d.la, d.lo], { renderer: r, radius: 5, color: '#fff', weight: 1, fillColor: COLORS.disasters, fillOpacity: 0.9 })
        .bindTooltip(`${esc(d.y ? d.y + '年 ' : '')}${esc(d.t)}`).on('click', () => pick(d.la, d.lo)).addTo(groups.disasters);
    }
    for (const t of state.data.tameike) {
      L.circleMarker([t.la, t.lo], { renderer: r, radius: 3, color: COLORS.tameike, weight: 0, fillColor: COLORS.tameike, fillOpacity: 0.7 })
        .bindTooltip(`${esc(t.n)}（貯水量 ${t.v ?? '-'}千m³）`).addTo(groups.tameike);
    }
    for (const p of state.data.phones) {
      L.circleMarker([p.la, p.lo], { renderer: r, radius: 4, color: '#fff', weight: 1, fillColor: COLORS.phones, fillOpacity: 0.95 })
        .bindTooltip(esc(p.n)).addTo(groups.phones);
    }
    for (const c of state.data.cameras) {
      L.circleMarker([c.la, c.lo], { renderer: r, radius: 4, color: '#fff', weight: 1, fillColor: COLORS.cameras, fillOpacity: 0.95 })
        .bindTooltip(esc(c.n)).addTo(groups.cameras);
    }
  }

  // ---------- ハザードタイルの地点判定 ----------
  const tileCache = new Map();
  async function pixelAt(layer, la, lo, z = 17) {
    const n = 2 ** z;
    const xf = ((lo + 180) / 360) * n;
    const rad = (la * Math.PI) / 180;
    const yf = ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n;
    const x = Math.floor(xf), y = Math.floor(yf);
    const px = Math.floor((xf - x) * 256), py = Math.floor((yf - y) * 256);
    const url = `${HAZ}${layer}/${z}/${x}/${y}.png`;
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
    const d = ctx.getImageData(px, py, 1, 1).data;
    return d[3] < 40 ? null : [d[0], d[1], d[2]];
  }
  function floodClass(rgb) {
    let best = null, bd = Infinity;
    for (const c of FLOOD_LEGEND) {
      const dd = (c.rgb[0] - rgb[0]) ** 2 + (c.rgb[1] - rgb[1]) ** 2 + (c.rgb[2] - rgb[2]) ** 2;
      if (dd < bd) { bd = dd; best = c; }
    }
    return best;
  }
  // 警戒区域は黄（230,200,50）、特別警戒区域は濃い赤（165,0,33）で描かれている
  const isRed = (rgb) => rgb && rgb[0] > 120 && rgb[1] < 90;
  async function hazardsAt(la, lo) {
    const [fl, ds, ky, js] = await Promise.all([
      pixelAt(LAYERS.flood, la, lo), pixelAt(LAYERS.doseki, la, lo), pixelAt(LAYERS.kyukei, la, lo), pixelAt(LAYERS.jisuberi, la, lo),
    ]);
    const err = [fl, ds, ky, js].includes('error');
    const sed = [];
    for (const [rgb, name] of [[ds, '土石流'], [ky, '急傾斜地の崩壊'], [js, '地すべり']]) {
      if (rgb && rgb !== 'error') sed.push({ name, special: isRed(rgb) });
    }
    return { err, flood: fl && fl !== 'error' ? floodClass(fl) : null, sed };
  }

  // ---------- 指定緊急避難場所（国土地理院）：skhb01=洪水, skhb02=崖崩れ・土石流・地すべり ----------
  const shelterCache = new Map();
  async function shelterTile(layer, x, y) {
    const url = `https://cyberjapandata.gsi.go.jp/xyz/${layer}/10/${x}/${y}.geojson`;
    if (!shelterCache.has(url)) {
      shelterCache.set(url, fetch(url).then((r) => (r.ok ? r.json() : { features: [] })).then((j) => j.features.map((f) => ({
        n: f.properties.name, a: f.properties.address || '', lo: f.geometry.coordinates[0], la: f.geometry.coordinates[1],
        f: [1, 2, 3, 4, 5, 6, 7, 8].filter((k) => f.properties['disaster' + k] === 1),
      }))).catch(() => null));
    }
    return shelterCache.get(url);
  }
  async function sheltersAt(la, lo) {
    const n = 2 ** 10;
    const xf = ((lo + 180) / 360) * n;
    const rad = (la * Math.PI) / 180;
    const yf = ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n;
    const x = Math.floor(xf), y = Math.floor(yf);
    const fx = xf - x, fy = yf - y;
    const tiles = [[x, y]];
    const dx = fx < 0.15 ? -1 : fx > 0.85 ? 1 : 0, dy = fy < 0.15 ? -1 : fy > 0.85 ? 1 : 0;
    if (dx) tiles.push([x + dx, y]);
    if (dy) tiles.push([x, y + dy]);
    if (dx && dy) tiles.push([x + dx, y + dy]);
    const get = async (layer) => {
      const parts = await Promise.all(tiles.map(([tx, ty]) => shelterTile(layer, tx, ty)));
      if (parts.some((p) => p === null)) return null;
      return parts.flat().map((s) => ({ ...s, d: dist({ la, lo }, s) })).sort((a, b) => a.d - b.d);
    };
    const [flood, sed] = await Promise.all([get('skhb01'), get('skhb02')]);
    return { flood, sed };
  }
  const SH_KIND = { 1: '洪水', 2: '土砂災害', 3: '高潮', 4: '地震', 5: '津波', 6: '大規模な火事', 7: '内水氾濫', 8: '火山' };

  async function placeName(la, lo) {
    try {
      const r = await fetch(`https://mreversegeocoder.gsi.go.jp/reverse-geocoder/LonLatToAddress?lat=${la}&lon=${lo}`);
      const j = await r.json();
      const cd = j?.results?.muniCd, nm = j?.results?.lv01Nm;
      if (cd) return `${MUNI[+cd] || ''}${nm && nm !== '－' ? nm : ''}` || '';
    } catch { /* 名前が取れなくてもカルテは作れる */ }
    return '';
  }

  // ---------- カルテ作成 ----------
  async function pick(la, lo, opts = {}) {
    if (!state.data) return;
    state.here = { la: +la.toFixed(5), lo: +lo.toFixed(5) };
    try { history.replaceState(null, '', `#${state.here.la},${state.here.lo}`); } catch { /* noop */ }
    if (hereMarker) hereMarker.remove();
    hereMarker = L.marker([la, lo], { title: 'カルテの地点' }).addTo(map);
    if (!opts.keepView) map.setView([la, lo], Math.max(map.getZoom(), 15));
    $('#hint').hidden = true;
    $('#empty').hidden = true;
    const out = $('#result');
    out.hidden = false;
    out.innerHTML = '<p class="k-label">カルテを作っています…</p>';
    const [name, haz, shel] = await Promise.all([opts.name ? Promise.resolve(opts.name) : placeName(la, lo), hazardsAt(la, lo), sheltersAt(la, lo)]);
    state.place = name || '選んだ地点';
    state.haz = haz;
    state.shel = shel;
    shelterLayer.clearLayers();
    const seen = new Set();
    for (const s of [...(shel.sed || []).slice(0, 15), ...(shel.flood || []).slice(0, 15)]) {
      if (seen.has(s.n + s.la)) continue;
      seen.add(s.n + s.la);
      L.circleMarker([s.la, s.lo], { radius: 6, color: '#fff', weight: 1.5, fillColor: COLORS.shelters, fillOpacity: 1 })
        .bindTooltip(`${esc(s.n)}<br>${s.f.map((k) => SH_KIND[k]).join('・')}に対応`).addTo(shelterLayer);
    }
    state.sample = !!opts.sample;
    render();
    if (!opts.sample && window.matchMedia('(max-width: 860px)').matches) $('#chart').scrollIntoView({ behavior: 'smooth' });
  }

  function near(list, r) {
    const h = state.here;
    return list.map((x) => ({ ...x, d: dist(h, x) })).filter((x) => r == null || x.d <= r).sort((a, b) => a.d - b.d);
  }

  function render() {
    const { here, radius, haz } = state;
    if (ring) ring.remove();
    ring = L.circle([here.la, here.lo], { radius, color: '#1f5f7a', weight: 1.5, fill: false, dashArray: '4 4', interactive: false }).addTo(map);

    const dis = near(state.data.disasters, radius);
    const tam = near(state.data.tameike, radius);
    const pho = near(state.data.phones, null).slice(0, 3);
    const cam = near(state.data.cameras, null).slice(0, 3);
    const nearestDis = dis.length ? null : near(state.data.disasters, null)[0];
    const events = groupEvents(dis);
    const disEv = events.filter((e) => e.kind === 'd');
    const disRecs = dis.filter((d) => d.k === 'd');

    // 所見
    const F = [];
    if (haz.sed.length) {
      const sp = haz.sed.some((s) => s.special);
      F.push({ t: '土砂災害警戒区域', lv: sp ? 3 : 2, v: sp ? '特別警戒区域の中' : '警戒区域の中', n: haz.sed.map((s) => s.name + (s.special ? '（特別）' : '')).join('・') });
    } else F.push({ t: '土砂災害警戒区域', lv: haz.err ? 'x' : 0, v: haz.err ? '判定できませんでした' : '区域の外', n: '地図タイルでの地点判定' });
    if (haz.flood) F.push({ t: '洪水の浸水想定（最大規模）', lv: haz.flood.lv, v: `${haz.flood.label}`, n: haz.flood.max > 3 ? '2階の床まで届く深さ' : haz.flood.max > 0.5 ? '1階の床上まで届く深さ' : '床下〜くるぶし程度' });
    else F.push({ t: '洪水の浸水想定（最大規模）', lv: haz.err ? 'x' : 0, v: haz.err ? '判定できませんでした' : '想定区域の外', n: '県・国の管理河川の想定' });
    const years = disRecs.map((d) => d.y).filter(Boolean);
    F.push({ t: `半径${fmtDist(radius)}の土砂災害の記録`, lv: disEv.length >= 2 || disRecs.length >= 5 ? 2 : disRecs.length ? 1 : 0, v: `${disEv.length}つの災害`,
      n: disRecs.length ? `記録${disRecs.length}件${years.length ? `・${Math.min(...years) === Math.max(...years) ? Math.min(...years) : `${Math.min(...years)}〜${Math.max(...years)}`}年` : ''}` : nearestDis ? `最寄りの記録まで ${fmtDist(nearestDis.d)}` : '' });
    const bigTam = tam.filter((t) => (t.v || 0) >= 10);
    F.push({ t: `半径${fmtDist(radius)}の防災重点ため池`, lv: bigTam.some((t) => t.d <= 500) ? 2 : tam.length ? 1 : 0, v: `${tam.length}か所`,
      n: tam.length ? `最大の貯水量 ${Math.max(...tam.map((t) => t.v || 0))}千m³` : '' });
    // 避難場所：土砂災害の区域内なら「土砂災害に対応」した場所を優先する
    const sh = state.shel || {};
    const useSed = haz.sed.length || !haz.flood;
    const shList = (useSed ? sh.sed : sh.flood) || [];
    const shKind = useSed ? '土砂災害' : '洪水';
    const sh0 = shList[0];
    if (sh0) F.push({ t: `${shKind}に対応した避難場所まで`, lv: sh0.d <= 1000 ? 0 : sh0.d <= 2000 ? 1 : 2, v: fmtDist(sh0.d), n: `${sh0.n}・徒歩約${Math.max(1, Math.round(sh0.d / WALK))}分（直線）` });
    else F.push({ t: '避難場所', lv: 'x', v: '読み込めませんでした', n: '市町のハザードマップで確認してください' });

    const todo = buildTodo({ dis, tam, sh0, haz });
    const summary = buildSummary({ haz, events: disEv, dis, radius });
    const card = loadCard(sh0, haz);
    const today = new Date();
    const dstr = `${today.getFullYear()}年${today.getMonth() + 1}月${today.getDate()}日`;
    const SRC = (t) => `<span class="src">${t}</span>`;

    $('#result').innerHTML = `
      ${state.sample ? '<p class="sample-note">例として<strong>坂町小屋浦</strong>のカルテを表示しています。住所を入れるか地図をタップすると、あなたの場所のカルテになります。</p>' : ''}
      <div class="k-head">
        <div>
          <div class="k-label">土地の記憶カルテ</div>
          <p class="k-place">${esc(state.place)}</p>
          <div class="k-meta">北緯 ${here.la.toFixed(5)}／東経 ${here.lo.toFixed(5)}・作成 ${dstr}</div>
        </div>
        <div class="k-actions">
          <button type="button" id="b-print">印刷する</button>
          <button type="button" id="b-copy">リンクをコピー</button>
        </div>
      </div>
      <div class="radius" role="group" aria-label="調べる範囲">調べる範囲：
        ${[500, 1000, 2000].map((r) => `<button type="button" data-r="${r}" aria-pressed="${r === radius}">${fmtDist(r)}</button>`).join('')}
      </div>
      <p class="summary">${summary}</p>

      <section class="sec">
        <h2>この土地の記憶 <span class="cnt">半径${fmtDist(radius)}・${disEv.length}つの災害${events.length > disEv.length ? `・対策や記録集${events.length - disEv.length}件` : ''}</span>${SRC('DoboX 砂防課')}</h2>
        ${dis.length ? `<p class="lead">広島県砂防課が残している過去の土砂災害の記録を、災害ごとにまとめました。新しい順です。</p>
          ${timeline(events)}
          <ul class="list" id="dis-list">${events.map((e, i) => disItem(e, i)).join('')}</ul>
          ${events.length > 4 ? '<button type="button" class="more" id="dis-more">古い災害の記録も見る</button>' : ''}`
          : `<p class="lead">この範囲には記録がありません。${nearestDis ? `いちばん近い記録は ${fmtDist(nearestDis.d)} 先の「${esc(nearestDis.t)}」です。` : ''}記録がないことは、安全であることを意味しません。</p>`}
      </section>

      <section class="sec">
        <h2>いまのリスクと距離</h2>
        <div class="findings">
          ${F.map((f) => `<div class="find" data-lv="${f.lv}"><span class="stripe"></span><div><h3>${esc(f.t)}</h3><div class="v">${esc(f.v)}</div><div class="n">${esc(f.n)}</div></div></div>`).join('')}
        </div>
      </section>

      <section class="sec">
        <h2>避難先の候補 <span class="cnt">${shKind}に対応した指定緊急避難場所</span>${SRC('国土地理院')}</h2>
        <p class="lead">市町が災害の種類ごとに指定している避難場所です。開設の状況は市町の発表で確認してください。</p>
        ${shList.length ? `<ul class="list">${shList.slice(0, 3).map((s) => `<li class="item plain"><div class="badge">${fmtDist(s.d)}</div><div>
          <div class="tt">${esc(s.n)}</div><div class="cm">${esc(s.a)}</div>
          <div class="chips">${s.f.map((k) => `<span class="chip${k === (useSed ? 2 : 1) ? ' chip-on' : ''}">${SH_KIND[k]}</span>`).join('')}</div>
          <div class="dist">徒歩約${Math.max(1, Math.round(s.d / WALK))}分（直線距離から）</div></div></li>`).join('')}</ul>`
          : '<p class="lead">避難場所のデータを読み込めませんでした。</p>'}
        ${pho[0] ? `<p class="sub-note">災害時に無料で使える電話（特設公衆電話）がいちばん近いのは<strong>${esc(pho[0].n)}</strong>（${fmtDist(pho[0].d)}）です。${SRC('DoboX NTT西日本')}</p>` : ''}
      </section>

      <section class="sec">
        <h2>近くの防災重点ため池 <span class="cnt">半径${fmtDist(radius)}・${tam.length}か所</span>${SRC('DoboX ため池・農地防災担当')}</h2>
        ${tam.length ? `<p class="lead">決壊すると下流に被害が出るおそれがあるため池です。PDFは県が公開しているため池のハザードマップです。</p>
          <ul class="list">${tam.slice(0, 5).map((t) => `<li class="item plain"><div class="badge">${fmtDist(t.d)}</div><div>
            <div class="tt">${esc(t.n)}<span class="dist">（${esc(t.m)}）</span></div>
            <div class="chips"><span class="chip">堤高 ${t.h ?? '-'}m</span><span class="chip">貯水量 ${t.v ?? '-'}千m³</span>
            ${safeUrl(t.p) ? `<a class="chip" href="${esc(safeUrl(t.p))}" target="_blank" rel="noopener">ハザードマップ(PDF)</a>` : ''}</div></div></li>`).join('')}</ul>`
          : '<p class="lead">この範囲に防災重点ため池はありません。</p>'}
      </section>

      <section class="sec">
        <h2>いつもの川・道を見ておく <span class="cnt">近くのライブカメラ</span>${SRC('DoboX 建設DX担当')}</h2>
        <p class="lead">晴れの日の様子を知っておくと、大雨のときの違いに気づけます。</p>
        <ul class="list">${cam.map((c) => `<li class="item plain"><div class="badge">${fmtDist(c.d)}</div><div>
          <div class="tt">${safeUrl(c.u) ? `<a href="${esc(safeUrl(c.u))}" target="_blank" rel="noopener">${esc(c.n)}</a>` : esc(c.n)}</div>
          <div class="cm">${esc(c.w)}（${esc(c.k)}）</div></div></li>`).join('')}</ul>
      </section>

      <section class="sec">
        <h2>わが家で決めておくこと</h2>
        <ul class="todo">${todo.map((t, i) => `<li><input type="checkbox" id="todo-${i}"><label for="todo-${i}">${t}</label></li>`).join('')}</ul>
      </section>

      <section class="sec card-sec">
        <h2>わが家の避難カード <span class="cnt">下書き・この端末だけに保存</span></h2>
        <p class="lead">カルテの内容から下書きを入れてあります。家族で話して書き直し、印刷して冷蔵庫などに貼ってください。</p>
        <div class="card">
          <label for="c-when">避難を始めるとき</label>
          <input id="c-when" data-k="when" value="${esc(card.when)}">
          <label for="c-where">避難先</label>
          <input id="c-where" data-k="where" value="${esc(card.where)}">
          <label for="c-route">避難先までの道で気をつける所</label>
          <input id="c-route" data-k="route" value="${esc(card.route)}" placeholder="例：沢を渡る橋、がけの下の道">
          <label for="c-stay">逃げ遅れたときに移る場所</label>
          <input id="c-stay" data-k="stay" value="${esc(card.stay)}">
          <label for="c-call">家族との連絡方法</label>
          <input id="c-call" data-k="call" value="${esc(card.call)}">
        </div>
        <div class="next">
          <a class="next-btn" href="https://www.pref.hiroshima.lg.jp/soshiki/249/linemytimeline.html" target="_blank" rel="noopener">広島県LINE「わが家の避難計画」で通知を受け取る</a>
          <button type="button" class="next-btn ghost" id="b-ics">見直しの日をカレンダーに入れる（梅雨前・防災の日）</button>
        </div>
      </section>

      <p class="note">このカルテは公開データからの目安です。区域の正式な指定、避難所の開設、避難情報は、${esc(state.place.match(/^.+?[市町](?=.)/)?.[0] || '市町')}のハザードマップと発表で確認してください。浸水・土砂の判定は国土地理院「重ねるハザードマップ」のタイルを地点で読み取ったものです。
      <a href="https://disaportal.gsi.go.jp/maps/?ll=${here.la},${here.lo}&z=16&base=pale&vs=c1j0l0u0" target="_blank" rel="noopener">重ねるハザードマップで確かめる</a></p>`;

    $('#b-print').onclick = () => window.print();
    $('#b-copy').onclick = async (e) => {
      try { await navigator.clipboard.writeText(location.href); e.target.textContent = 'コピーしました'; }
      catch { e.target.textContent = location.href; }
    };
    document.querySelectorAll('.radius button').forEach((b) => (b.onclick = () => { state.radius = +b.dataset.r; render(); }));
    const more = $('#dis-more');
    if (more) more.onclick = () => { document.querySelectorAll('#dis-list .item[hidden]').forEach((x) => (x.hidden = false)); more.remove(); };
    document.querySelectorAll('.goto').forEach((b) => (b.onclick = () => {
      const la = +b.dataset.la, lo = +b.dataset.lo;
      map.flyTo([la, lo], 17, { duration: 0.8 });
      L.popup().setLatLng([la, lo]).setContent(esc(b.dataset.t)).openOn(map);
      if (window.matchMedia('(max-width: 860px)').matches) $('.map-wrap').scrollIntoView({ behavior: 'smooth' });
    }));
    document.querySelectorAll('.card input').forEach((inp) => inp.addEventListener('input', () => saveCard(inp.dataset.k, inp.value)));
    $('#b-ics').onclick = () => downloadIcs();
  }

  // ---------- 普段使い：年2回の見直し日をカレンダーへ ----------
  function downloadIcs() {
    const url = location.href;
    const ev = (uid, md, title) => [
      'BEGIN:VEVENT', `UID:${uid}-${state.here.la}-${state.here.lo}@tochi-kioku-karte`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`,
      `DTSTART;VALUE=DATE:${new Date().getFullYear() + (Number(md) <= Number(String(new Date().getMonth() + 1).padStart(2, '0') + String(new Date().getDate()).padStart(2, '0')) ? 1 : 0)}${md}`,
      'RRULE:FREQ=YEARLY', `SUMMARY:${title}`, `DESCRIPTION:${state.place}のカルテを開いて、避難カードを家族で見直す ${url}`, 'END:VEVENT'];
    const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//tochi-kioku-karte//JA', 'CALSCALE:GREGORIAN',
      ...ev('rainy', '0601', '梅雨入り前：わが家の避難カードを見直す'), ...ev('bousai', '0901', '防災の日：わが家の避難カードを見直す'), 'END:VCALENDAR'].join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
    a.download = 'karte-minaoshi.ics';
    document.body.appendChild(a); a.click(); a.remove();
  }

  // ---------- 所見のまとめ（平易な文章） ----------
  function buildSummary({ haz, events, dis, radius }) {
    const s = [];
    if (haz.sed.length) {
      const sp = haz.sed.some((x) => x.special);
      s.push(`この地点は、土砂災害（${haz.sed.map((x) => x.name).join('・')}）の<strong>${sp ? '特別警戒区域' : '警戒区域'}の中</strong>にあります。`);
    }
    if (haz.flood) s.push(`川があふれたときは、<strong>最大${haz.flood.label}</strong>浸水する想定です。`);
    const dated = events.filter((e) => e.y).sort((a, b) => a.y - b.y);
    if (dated.length >= 2) {
      const g = maxGap(dated);
      s.push(`半径${fmtDist(radius)}では、${dated[0].y}年の「${esc(dated[0].name)}」から${dated[dated.length - 1].y}年の「${esc(dated[dated.length - 1].name)}」まで、<strong>${events.length}回</strong>の土砂災害が記録されています。${dated.length === 2 ? `2つの災害の間は<strong>${g.gap}年</strong>です。` : `災害と災害の間は最も長くて<strong>${g.gap}年</strong>あいていました。`}${g.gap >= 30 ? "前の災害を知る人が少なくなったころに、次の災害が起きています。" : ""}`);
    } else if (dated.length === 1) {
      s.push(`半径${fmtDist(radius)}では、${dated[0].y}年の「${esc(dated[0].name)}」の記録が${dated[0].recs.length}件あります。`);
    } else if (!events.length) {
      const m = dis.filter((d) => d.k === 'm').length;
      s.push(`半径${fmtDist(radius)}に土砂災害の記録はありません${m ? `（砂防えん堤・砂留などの対策の記録は${m}件あります）` : ''}。記録がないことは、安全であることを意味しません。`);
    }
    const stones = dis.filter(isStone);
    if (stones.length) s.push(`近くには、災害を伝える<strong>碑が${stones.length}基</strong>残っています。`);
    const high = haz.sed.length || (haz.flood && haz.flood.lv >= 2);
    s.push(high ? '大雨のときは、<strong>早めの避難</strong>が必要な場所です。' : '避難先と、そこまでの道を確かめておきましょう。');
    return s.join('');
  }
  function maxGap(dated) {
    let best = { gap: 0, a: null, b: null };
    for (let i = 1; i < dated.length; i++) {
      const g = dated[i].y - dated[i - 1].y;
      if (g > best.gap) best = { gap: g, a: dated[i - 1], b: dated[i] };
    }
    return best;
  }
  const isStone = (d) => /碑|記念|伝承|供養|慰霊|地蔵|報恩/.test(d.t);

  // ---------- 年表（1900年〜今） ----------
  function timeline(events) {
    const dated = events.filter((e) => e.y);
    if (!dated.length) return '';
    const y0 = Math.min(1900, Math.floor(Math.min(...dated.map((e) => e.y)) / 25) * 25), y1 = new Date().getFullYear();
    const W = 380, X0 = 22, X1 = W - 22;
    const x = (y) => X0 + ((y - y0) / (y1 - y0)) * (X1 - X0);
    const ticks = [];
    for (let y = y0; y <= y1; y += 25) ticks.push(y);
    const sorted = [...dated].sort((a, b) => a.y - b.y);
    const sortedD = sorted.filter((e) => e.kind === 'd');
    const g = sortedD.length >= 2 ? maxGap(sortedD) : null;
    const dots = sorted.map((e) => {
      const cx = x(e.y).toFixed(1);
      if (e.kind === 'm') return `<g><title>${e.y}年 ${esc(e.name)}（対策の記録）</title><rect x="${(cx - 4).toFixed(1)}" y="16" width="8" height="8" class="tl-measure"/></g>`;
      const r = Math.min(11, 4 + Math.sqrt(e.recs.length) * 2);
      const stone = e.recs.some(isStone);
      return `<g><title>${e.y}年 ${esc(e.name)}（記録${e.recs.length}件）</title><circle cx="${cx}" cy="34" r="${r.toFixed(1)}" class="tl-dot${stone ? ' tl-stone' : ''}"/></g>`;
    }).join('');
    const gap = g && g.gap >= 10 ? `<line x1="${x(g.a.y)}" x2="${x(g.b.y)}" y1="58" y2="58" class="tl-gap"/><text x="${(x(g.a.y) + x(g.b.y)) / 2}" y="72" class="tl-gaptext" text-anchor="middle">${g.gap}年のあいだ災害の記録なし</text>` : '';
    return `<figure class="timeline" aria-label="災害の年表"><svg viewBox="0 0 ${W} 100" role="img">
      <line x1="${X0}" x2="${X1}" y1="34" y2="34" class="tl-axis"/>
      ${ticks.map((t) => `<line x1="${x(t)}" x2="${x(t)}" y1="30" y2="38" class="tl-axis"/><text x="${x(t)}" y="96" text-anchor="middle" class="tl-tick">${t}</text>`).join('')}
      <line x1="${x(y1)}" x2="${x(y1)}" y1="14" y2="44" class="tl-now"/><text x="${x(y1)}" y="10" text-anchor="end" class="tl-tick">今</text>
      ${gap}${dots}
    </svg><figcaption>●は災害（大きさは記録の数）、<span class="tl-key"></span>は碑などの伝承が残る災害${sorted.some((e) => e.kind === 'm') ? '、<span class="tl-key sq"></span>は砂防えん堤などの対策や記録集' : ''}。</figcaption></figure>`;
  }

  // ---------- 避難カード（この端末だけに保存） ----------
  const cardKey = () => `karte-card:${state.here.la.toFixed(3)},${state.here.lo.toFixed(3)}`;
  function loadCard(sh0, haz) {
    const high = haz.sed.length || (haz.flood && haz.flood.lv >= 2);
    const def = {
      when: high ? '警戒レベル3「高齢者等避難」が出たら、家族全員で避難を始める' : '警戒レベル4「避難指示」が出たら避難する（迷ったら早めに）',
      where: sh0 ? `${sh0.n}（約${fmtDist(sh0.d)}）` : '',
      route: '',
      stay: haz.sed.length ? '斜面から遠い側の2階の部屋' : (haz.flood ? '2階以上の部屋' : ''),
      call: '災害用伝言ダイヤル 171',
    };
    try { return { ...def, ...JSON.parse(localStorage.getItem(cardKey()) || '{}') }; } catch { return def; }
  }
  function saveCard(k, v) {
    try {
      const cur = JSON.parse(localStorage.getItem(cardKey()) || '{}');
      cur[k] = v;
      localStorage.setItem(cardKey(), JSON.stringify(cur));
    } catch { /* 保存できなくても入力はそのまま使える */ }
  }

  // 同じ災害（タグの先頭）の記録を1つの出来事にまとめる。年の新しい順
  function groupEvents(dis) {
    const g = new Map();
    for (const d of dis) {
      const name = (d.g.split(',')[0] || d.t).trim();
      const key = d.k + ':' + name;
      if (!g.has(key)) g.set(key, { name: d.k === 'm' ? d.t.replace(/^歴史的(土木|砂防)施設s*/, '') : name, y: d.y, kind: d.k, recs: [] });
      const e = g.get(key);
      e.recs.push(d);
      if (!e.y && d.y) e.y = d.y;
    }
    return [...g.values()].sort((a, b) => (b.y || 0) - (a.y || 0) || a.recs[0].d - b.recs[0].d);
  }

  function disItem(e, i) {
    const first = e.recs[0];
    const cm = first.c.length > 130 ? first.c.slice(0, 130) + '…' : first.c;
    const links = e.recs.slice(0, 4).map((d) => `<li>${isStone(d) ? '<span class="stone">碑</span>' : ''}${safeUrl(d.u) ? `<a href="${esc(safeUrl(d.u))}" target="_blank" rel="noopener">${esc(d.t)}</a>` : esc(d.t)}
      <button type="button" class="goto" data-la="${d.la}" data-lo="${d.lo}" data-t="${esc(d.t)}" title="地図でこの場所を見る">地図（${fmtDist(d.d)}）</button></li>`).join('');
    return `<li class="item${e.kind === 'm' ? ' is-m' : ''}"${i >= 4 ? ' hidden' : ''}><div class="yr">${e.y ?? '—'}<small>${esc(wareki(e.y))}</small></div><div>
      <div class="tt">${e.kind === 'm' ? '<span class="kind-m">対策・記録</span>' : ''}${esc(e.name)}</div>
      <div class="dist">記録${e.recs.length}件・いちばん近い記録まで${fmtDist(first.d)}</div>
      <div class="cm">${esc(cm)}</div>
      <ul class="recs">${links}</ul>${e.recs.length > 4 ? `<div class="dist">ほか${e.recs.length - 4}件</div>` : ''}</div></li>`;
  }

  function buildTodo({ dis, tam, sh0, haz }) {
    const t = [];
    if (haz.sed.length) {
      t.push('<strong>警戒レベル3「高齢者等避難」</strong>が出たら、誰を・いつ・どこへ移すか家族で決める（土砂災害警戒区域の中です）');
      t.push('逃げ遅れたときの場所として、斜面や沢から遠い側の2階の部屋を決めておく');
    }
    if (haz.flood) {
      t.push(haz.flood.max > 3
        ? '浸水想定が3mを超えます。2階に上がる避難では足りないので、<strong>浸水しない場所への立ち退き避難</strong>を前提にする'
        : '浸水したら上の階へ。車は早めに高い場所へ移す段取りを決める');
    }
    if (dis.length) {
      const old = dis.filter((d) => d.y).sort((a, b) => a.y - b.y)[0];
      if (old) t.push(`この近くでは<strong>${old.y}年（${wareki(old.y)}）</strong>にも災害が記録されています。当時のことを知る人に話を聞いてみる`);
    }
    if (tam.length) t.push(`近くのため池（${esc(tam[0].n)}など）のハザードマップで、決壊したときに水が来る範囲を確かめる`);
    if (sh0) t.push(`避難先の候補「${esc(sh0.n)}」まで実際に歩いて、かかる時間と危ない場所を確かめる`);
    t.push('市町の防災メールや防災アプリに登録し、雨の情報を受け取れるようにする');
    t.push('非常持出袋（水・食料・薬・充電器・懐中電灯）を玄関の近くに置く');
    return t;
  }

  // ---------- 入力 ----------
  map.on('click', (e) => pick(e.latlng.lat, e.latlng.lng, { keepView: true }));
  document.querySelectorAll('.samples button').forEach((b) => (b.onclick = () => {
    const [la, lo] = b.dataset.ll.split(',').map(Number);
    pick(la, lo);
  }));
  $('#search').addEventListener('submit', async (e) => {
    e.preventDefault();
    const q = $('#q').value.trim();
    if (!q) return;
    const query = /広島/.test(q) ? q : `広島県${q}`;
    try {
      const r = await fetch(`https://msearch.gsi.go.jp/address-search/AddressSearch?q=${encodeURIComponent(query)}`);
      const list = await r.json();
      const hit = list.find((x) => /広島県/.test(x.properties.title)) || list[0];
      if (!hit) { $('#q').value = ''; $('#q').placeholder = '見つかりませんでした。町名まで入れてください'; return; }
      const [lo, la] = hit.geometry.coordinates;
      pick(la, lo, { name: hit.properties.title.replace(/^広島県/, '') });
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
  loadData().then(() => {
    if (/^#-?\d/.test(location.hash)) fromHash();
    else pick(34.304, 132.512, { sample: true, name: '安芸郡坂町小屋浦' });
  });
})();
