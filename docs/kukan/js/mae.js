// 乗る前に見ておく（#/mae、#/mae/<stop_id>）。よく使う停留所の近くで揺れたら、どこへ歩くか。
// 上の4つの関数は DOM に触らない（テストから読む）。
import { h } from "./dom.js";
import { STATUS_LABEL } from "./calc.js";
import { lineSample } from "./band.js";
import { distanceToLine } from "./geo.js";
import { loadStops, loadIndex } from "./data.js";
import { stopSheet } from "./print.js";

const KIND = { shelter: "避難場所", outside: "浸水想定区域の外" };
const NEAR_M = 500; // 同じ名前の標柱をひとまとめにする距離
const LORE_M = 2000;

export function normKana(str) {
  return String(str || "").normalize("NFKC").toLowerCase()
    .replace(/[ァ-ヶ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60))
    .replace(/\s+/g, "");
}

const distM = (a, b) => distanceToLine([[a.lon, a.lat]], b.lon, b.lat);

export function sameNameIds(stops, stopId, maxM = NEAR_M) {
  const base = stops[stopId];
  if (!base) return [];
  return Object.keys(stops).filter((id) => stops[id].name === base.name && distM(stops[id], base) <= maxM);
}

export function searchStops(stops, q, limit = 30) {
  const nq = normKana(q);
  if (!nq) return [];
  const byName = new Map();
  for (const [id, st] of Object.entries(stops)) {
    if (!normKana(st.name).includes(nq)) continue;
    if (!byName.has(st.name)) byName.set(st.name, []);
    byName.get(st.name).push(id);
  }
  const out = [];
  for (const [name, ids] of byName) {
    const left = new Set(ids);
    for (const id of ids) {
      if (!left.has(id)) continue;
      const cluster = sameNameIds(stops, id).filter((x) => left.has(x));
      cluster.forEach((x) => left.delete(x));
      out.push({ name, ids: cluster, score: normKana(name).startsWith(nq) ? 0 : 1 });
    }
  }
  out.sort((a, b) => a.score - b.score || [...a.name].length - [...b.name].length || b.ids.length - a.ids.length || a.name.localeCompare(b.name, "ja"));
  return out.slice(0, limit).map(({ name, ids }) => ({ name, ids }));
}

export function loreText(s) {
  return String(s || "").replace(/<br\s*\/?>/gi, " ").replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
}

// ---------- 画面 ----------

function tileXY(lon, lat, z) {
  const n = 2 ** z;
  const x = Math.floor(((lon + 180) / 360) * n);
  const r = (lat * Math.PI) / 180;
  const y = Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n);
  return [x, y];
}

async function nearbyLore(lon, lat) {
  const d = 0.025;
  const keys = new Set();
  for (const [a, b] of [[lon - d, lat - d], [lon + d, lat - d], [lon - d, lat + d], [lon + d, lat + d]]) keys.add(tileXY(a, b, 7).join("/"));
  const feats = [];
  for (const k of keys) {
    try {
      const r = await fetch(`https://cyberjapandata.gsi.go.jp/xyz/disaster_lore_all/7/${k}.geojson`);
      if (r.ok) feats.push(...((await r.json()).features || []));
    } catch {
      /* 伝承碑が読めなくても、ほかは出す */
    }
  }
  return feats
    .map((f) => ({ p: f.properties || {}, d: distM({ lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] }, { lon, lat }) }))
    .filter((x) => x.d <= LORE_M)
    .sort((a, b) => a.d - b.d)
    .slice(0, 3);
}

function searchBox(stops, index, initial) {
  const list = h("ol", { class: "found" });
  const routesAt = (ids) => {
    const names = new Set();
    ids.forEach((id) => (stops[id].at || []).forEach(({ p }) => {
      const e = index.patterns.find((x) => x.id === p);
      if (e && e.route_name) names.add(e.route_name);
    }));
    return [...names].slice(0, 4).join("・") + (names.size > 4 ? " ほか" : "");
  };
  const show = (q) => {
    const r = searchStops(stops, q);
    list.replaceChildren(...r.map((x) => h("li", {}, h("a", { href: `#/mae/${x.ids[0]}` }, x.name), h("span", { class: "hs" }, routesAt(x.ids)))));
    if (q && !r.length) list.replaceChildren(h("li", { class: "muted" }, "見つかりませんでした。名前の一部（ひらがなでも）を入れてください。"));
  };
  const input = h("input", { type: "search", class: "find", placeholder: "停留所の名前（例：はりまや橋）", value: initial || "", "aria-label": "停留所の名前",
    oninput: (e) => show(e.target.value) });
  if (initial) show(initial);
  return h("div", { class: "finder" }, input, list);
}

export async function renderMae(view, isCurrent, stopId) {
  const [stops, index] = await Promise.all([loadStops(), loadIndex()]);
  if (!isCurrent()) return null;
  const head = h("header", { class: "sheet-head" },
    h("p", { class: "form-no" }, "様式 区-4", h("span", {}, "乗る前に見ておく")),
    h("h2", {}, "よく使う停留所の近くで揺れたら"),
    h("p", { class: "lead" }, "いつも乗り降りする停留所の名前を入れてください。その近くを走っているときに揺れたら、どこへ歩くかが出ます。"));
  if (!stopId || !stops[stopId]) {
    view.replaceChildren(h("section", { class: "sheet" }, head, searchBox(stops, index, ""),
      stopId ? h("p", { class: "fine" }, "その停留所は見つかりませんでした。") : null));
    return null;
  }
  const stop = stops[stopId];
  const ids = sameNameIds(stops, stopId);
  const { rows, routes, sheet } = await stopSheet(stops, stopId);
  if (!isCurrent()) return null;
  const loreBox = h("div", { class: "lore" }, h("p", { class: "fine" }, "近くの自然災害伝承碑を探しています…"));
  const mapEl = h("div", { class: "map mae-map" });
  // 同じ名前ののりば。行き先で見分ける（のりばごとに、その場所から測った逃げる先を出す）
  const poleLabel = (id) => {
    const names = [...new Set((stops[id].at || []).map(({ p }) => (index.patterns.find((e) => e.id === p) || {}).headsign)
      .filter(Boolean).map((x) => String(x).split(";").pop().replace(/（.*$/, "").trim()))].slice(0, 2);
    return names.length ? `${names.join("・")} 方面` : "行き先の分からない";
  };
  const others = ids.filter((x) => x !== stopId);

  const table = rows.length
    ? h("div", { class: "scroll" }, h("table", { class: "ruled mae" },
      h("thead", {}, h("tr", {}, h("th", {}, "逃げる先・方角"), h("th", { class: "num" }, "道のり"), h("th", { class: "num" }, "歩いて（ふつう・ゆっくり）"),
        h("th", { class: "num" }, "津波まで"), h("th", {}, "判定"))),
      h("tbody", {}, rows.map((m, k) => {
        const c = m.x.cand;
        return h("tr", { class: `st-${m.x.status}` },
          h("td", {}, h("b", { class: "sh-no on" }, k + 1), c ? c.name : "見つからない（要確認）", c ? h("span", { class: "hs" }, `${KIND[c.kind]}・${c.bearing}へ`) : null),
          h("td", { class: "num", "data-l": "道のり" }, c ? `${c.dist_m}` : "—", c ? h("small", {}, "m") : null),
          h("td", { class: "num", "data-l": "歩いて" }, c ? `${Math.ceil(m.x.walkNormal)}・${Math.ceil(m.x.walkSlow)}` : "—", c ? h("small", {}, "分") : null),
          h("td", { class: "num", "data-l": "津波まで" }, sheet.arrival_min ?? "—", h("small", {}, "分")),
          h("td", { class: "c-judge" }, lineSample(m.x.status), STATUS_LABEL[m.x.status]));
      }))))
    : h("p", { class: "tally" }, (stop.at || []).length ? "この停留所と、前後の区間には、浸水の想定がありません。" : "この停留所を通る系統の区間が見つかりませんでした。");

  view.replaceChildren(h("section", { class: "sheet" },
    h("header", { class: "sheet-head" },
      h("p", { class: "form-no" }, "様式 区-4", h("span", {}, "乗る前に見ておく"), h("a", { href: "#/mae" }, "ほかの停留所を探す")),
      h("h2", {}, stop.name, h("span", { class: "hs" }, others.length ? `停留所（${poleLabel(stopId)}ののりば）` : "停留所")),
      h("p", { class: "caveat" }, "揺れが収まったら、運転士の案内で降りて、下の逃げる先へ歩いてください。道のりと方角は、この停留所から測っています。津波が来るまでの分は、市町村の中で一番早く津波が来る海岸の時間です。"),
      routes.length ? h("p", { class: "fine" }, `この停留所を通る系統：${routes.join("、")}`) : null,
      others.length ? h("p", { class: "fine" }, "同じ名前のほかののりば：", ...others.map((x, k) => [k ? "、" : "", h("a", { href: `#/mae/${encodeURIComponent(x)}` }, poleLabel(x))]).flat()) : null),
    table,
    h("div", { class: "mae-grid" }, h("div", { class: "map-row" }, mapEl),
      h("div", {}, h("p", { class: "band-t" }, "近くに残る自然災害伝承碑（2km 以内）"), loreBox)),
    h("div", { class: "tools" }, h("a", { class: "btn", href: `#/print/stop/${stopId}` }, "この停留所の掲示を印刷する")),
    h("p", { class: "fine" }, "伝承碑：国土地理院「自然災害伝承碑」。逃げる先：国土地理院の指定緊急避難場所（津波）と浸水想定区域の外。最新の指定は市町村に確かめてください。")));

  let map = null;
  if (window.L) {
    const L = window.L;
    map = L.map(mapEl, { scrollWheelZoom: false, zoomSnap: 0.5 });
    L.tileLayer("https://cyberjapandata.gsi.go.jp/xyz/pale/{z}/{x}/{y}.png", {
      attribution: '<a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank" rel="noopener">地理院タイル</a>', maxZoom: 18,
    }).addTo(map);
    const pts = [[stop.lat, stop.lon]];
    L.marker([stop.lat, stop.lon], { icon: L.divIcon({ className: "pin-stop", html: "停", iconSize: [22, 22] }) }).addTo(map);
    rows.forEach((m, k) => {
      if (!m.x.cand) return;
      pts.push([m.x.cand.lat, m.x.cand.lon]);
      L.marker([m.x.cand.lat, m.x.cand.lon], { icon: L.divIcon({ className: `pin pin-${m.x.cand.kind} on`, html: `${k + 1}`, iconSize: [22, 22] }) })
        .bindTooltip(h("span", {}, `${k + 1}. ${m.x.cand.name}`)).addTo(map);
    });
    if (pts.length > 1) map.fitBounds(pts, { padding: [30, 30], maxZoom: 17 });
    else map.setView(pts[0], 16);
  }

  nearbyLore(stop.lon, stop.lat).then((items) => {
    if (!isCurrent()) return;
    if (!items.length) {
      loreBox.replaceChildren(h("p", { class: "fine" }, "2km 以内に登録された伝承碑はありません。"));
      return;
    }
    loreBox.replaceChildren(h("ol", { class: "lore-list" }, items.map((x) => h("li", {},
      h("b", {}, loreText(x.p.LoreName) || "（名前なし）"),
      h("span", { class: "hs" }, [loreText(x.p.DisasterName), x.p.LoreYear && String(x.p.LoreYear).trim() ? `${String(x.p.LoreYear).trim()}年建立` : "", `ここから約 ${Math.round(x.d / 100) / 10}km`].filter(Boolean).join("・"))))));
  });

  return () => { if (map) map.remove(); };
}
