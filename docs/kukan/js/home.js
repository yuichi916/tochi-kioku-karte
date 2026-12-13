// 地図の画面（#/、使い方の手順 ①）。高知全体の地図に全系統の区間を描き、横に系統の一覧と検索を置く。
import { h } from "./dom.js";
import { loadIndex, loadOverview, getEdits } from "./data.js";
import { getSettings } from "./settings.js";
import { briefStatuses, ledgerSummary, mapStyle, PALE, GSI_ATTR } from "./ledger.js";
import { purposeLine, stepsGuide, premiseDisclosure, legend, disclosure } from "./chrome.js";
import { STATUS_RANK, segmentWorst, patternSegments, routeCode, routeName, destShort, originLabel, shareCounts, matchPattern,
  patternStopNames, lookAlikeLabels, segmentRoutes } from "./overview.js";
import { searchStops } from "./mae.js";

// 画面を作り直しても（前提を変えたとき・もどってきたとき）地図の位置・検索・絞り込みを覚えておく
const memo = { view: null, q: "", seg: null };

export async function renderHome(view, isCurrent) {
  const index = await loadIndex();
  let ov = null;
  try {
    ov = await loadOverview();
  } catch {
    ov = null; // 全体の地図が読めなくても、一覧と検索は使える
  }
  if (!isCurrent()) return null;
  if (ov && memo.seg !== null && !ov.segments[memo.seg]) memo.seg = null;

  const settings = getSettings();
  const edits = getEdits().all();
  const sum = ledgerSummary(index, edits, settings);
  const statusesById = Object.fromEntries(index.patterns.map((p) => [p.id, briefStatuses(p, edits, settings)]));
  const info = (id) => ov?.patterns?.[id];
  const bad = (p) => sum.perPattern[p.id].late + sum.perPattern[p.id].nocand;
  const wet = index.patterns.filter((p) => p.inundated_m > 0);
  const dry = index.patterns.filter((p) => !(p.inundated_m > 0));
  wet.sort((a, b) => bad(b) - bad(a) || sum.perPattern[b.id].tight - sum.perPattern[a.id].tight || b.inundated_m - a.inundated_m);
  const withLate = wet.filter((p) => bad(p) > 0).length;
  const segsOf = ov ? patternSegments(ov) : {};
  const wetIds = new Set(wet.map((p) => p.id));
  // 番号・名前・行き先・始発が同じに見える系統の見分け（「高知競馬場 経由・平日の便なし」など）
  const labels = ov ? lookAlikeLabels(index.patterns, ov.patterns, patternStopNames(ov)) : {};

  let map = null;
  let hl = null;
  let sel = null;
  const L = window.L;
  const latlngs = (line) => line.map(([lon, lat]) => [lat, lon]);

  function highlight(pid) {
    if (!map) return;
    if (hl) { hl.remove(); hl = null; }
    if (!pid || !segsOf[pid]) return;
    hl = L.layerGroup(segsOf[pid].map((k) => L.polyline(latlngs(ov.segments[k].line),
      { color: "#23241f", weight: 11, opacity: 0.45, interactive: false }))).addTo(map);
    hl.eachLayer((x) => x.bringToBack());
  }

  // 押した区間に墨の縁を付ける（絞り込みの間ずっと）
  function markSeg() {
    if (!map) return;
    if (sel) { sel.remove(); sel = null; }
    if (memo.seg === null) return;
    sel = L.polyline(latlngs(ov.segments[memo.seg].line), { color: "#23241f", weight: 13, opacity: 0.9, interactive: false }).addTo(map);
    sel.bringToBack();
  }

  // ---------- 一覧 ----------
  const listEl = h("ol", { class: "route-list" });
  const stopHits = h("ul", { class: "stop-hits" });
  const filterBar = h("p", { class: "filter-bar", hidden: true });

  function row(p) {
    const c = shareCounts(statusesById[p.id]);
    const code = routeCode(p);
    const origin = originLabel(info(p.id));
    return h("li", {}, h("a", {
      class: "rt", href: `#/p/${p.id}`,
      onmouseenter: () => highlight(p.id), onmouseleave: () => highlight(null),
      onfocus: () => highlight(p.id), onblur: () => highlight(null),
    },
    h("span", { class: code ? "rt-code" : "rt-code empty" }, code),
    h("span", { class: "rt-main" },
      h("span", { class: "rt-name" }, routeName(p, info(p.id))),
      h("span", { class: "rt-dest" }, `${destShort(p)} 行き`, origin ? `　${origin}` : "", labels[p.id] ? h("b", { class: "rt-via" }, `　${labels[p.id]}`) : null)),
    h("span", { class: c.bad ? "rt-bad" : "rt-bad zero", title: "間に合わない区間の数" }, c.bad ? String(c.bad) : "—"),
    h("span", { class: "rt-share", title: `間に合わない ${c.bad}・ぎりぎり ${c.tight}・余裕あり ${c.ok}（区間の数）` },
      h("i", { class: "sh-bad", style: `flex-grow:${c.bad}` }),
      h("i", { class: "sh-tight", style: `flex-grow:${c.tight}` }),
      h("i", { class: "sh-ok", style: `flex-grow:${c.ok}` }))));
  }

  function drawList() {
    const segPids = memo.seg !== null && ov ? new Set(segmentRoutes(ov.segments[memo.seg].refs, wetIds)) : null;
    const shown = wet.filter((p) => (!segPids || segPids.has(p.id)) && matchPattern(p, info(p.id), memo.q));
    listEl.replaceChildren(...(shown.length ? shown.map(row) : [h("li", { class: "rt-none" }, "当てはまる系統がありません。")]));
    const hits = ov && memo.q.trim() ? searchStops(ov.stops, memo.q, 5) : [];
    stopHits.replaceChildren(...hits.map((x) => h("li", {}, h("a", { href: `#/mae/${encodeURIComponent(x.ids[0])}` },
      "停留所：", h("b", {}, x.name), x.ids.length > 1 ? `（のりば ${x.ids.length}）` : ""))));
    if (segPids) {
      filterBar.replaceChildren(`この区間を通る系統（${segPids.size}）`, " ",
        h("a", { href: "#/", onclick: (e) => { e.preventDefault(); memo.seg = null; if (map) map.closePopup(); drawList(); } }, "絞り込みをやめる"));
      filterBar.hidden = false;
    } else {
      filterBar.hidden = true;
    }
    markSeg();
  }

  const input = h("input", { type: "search", class: "find", value: memo.q, placeholder: "系統・行き先・停留所の名前",
    "aria-label": "系統・行き先・停留所の名前で探す", oninput: (e) => { memo.q = e.target.value; drawList(); } });

  // ---------- 地図 ----------
  const mapEl = h("div", { class: "map home-map" });

  function onSegClick(k, latlng) {
    const seg = ov.segments[k];
    const name = (sid) => ov.stops[sid]?.name || sid;
    // 一覧に出る系統（浸水する区間がある系統）だけを数える。0 なら絞らない
    const n = segmentRoutes(seg.refs, wetIds).length;
    L.popup({ autoPan: false }).setLatLng(latlng)
      .setContent(h("span", { class: "seg-pop" }, h("b", {}, `${name(seg.from)} → ${name(seg.to)}`), h("br"),
        n ? `${n} 系統が通ります` : "浸水の想定がない区間です"))
      .openOn(map);
    memo.seg = n ? k : null;
    drawList();
  }

  const tally = h("p", { class: "tally" }, `${index.patterns.length} 系統のうち `, h("b", {}, `${withLate}`),
    ` 系統に、揺れたら間に合わない区間があります（揺れてから ${settings.prepMin} 分で歩き出すとき）。`);

  view.replaceChildren(h("section", { class: "home" },
    purposeLine(),
    stepsGuide(1, {}),
    h("div", { class: "home-grid" },
      h("div", { class: "home-mapcol" }, h("div", { class: "map-row" }, mapEl), tally, premiseDisclosure(settings)),
      h("aside", { class: "home-side", "aria-label": "系統の一覧" },
        input, stopHits, filterBar,
        h("p", { class: "rt-head" }, h("span", {}), h("span", {}, "系統・行き先（帯は区間の判定の割合）"), h("span", {}, "間に合わない")),
        listEl,
        dry.length ? disclosure(`浸水の想定がない系統（${dry.length}）`,
          h("p", { class: "fine" }, dry.map((p) => `${routeName(p, info(p.id))}（${destShort(p)} 行き）`).join("、")), { key: "dry" }) : null)),
    h("p", { class: "fine" }, "津波が来るまでの分は、市町村ごとの最短の時間です。くわしくは ", h("a", { href: "#/about" }, "このサイトについて"), "。")));
  drawList();

  if (L && ov) {
    map = L.map(mapEl, { scrollWheelZoom: false, zoomSnap: 0.5, renderer: L.canvas({ tolerance: 8 }) });
    L.tileLayer(PALE, { attribution: GSI_ATTR, maxZoom: 18, minZoom: 8 }).addTo(map);
    const order = ov.segments.map((seg, k) => ({ k, st: segmentWorst(seg.refs, statusesById) }))
      .sort((a, b) => STATUS_RANK[a.st] - STATUS_RANK[b.st]);
    const wetPts = [];
    for (const { k, st } of order) {
      const ll = latlngs(ov.segments[k].line);
      L.polyline(ll, mapStyle(st)).on("click", (e) => onSegClick(k, e.latlng)).addTo(map);
      if (st !== "none") wetPts.push(...ll);
    }
    const Legend = L.Control.extend({ onAdd() {
      const el = legend();
      el.classList.add("map-legend");
      L.DomEvent.disableClickPropagation(el);
      return el;
    } });
    new Legend({ position: "bottomleft" }).addTo(map);
    if (memo.view) map.setView(memo.view.center, memo.view.zoom);
    else if (wetPts.length) map.fitBounds(L.latLngBounds(wetPts), { padding: [16, 16] });
    else map.setView([33.56, 133.54], 12);
    map.on("moveend", () => { memo.view = { center: map.getCenter(), zoom: map.getZoom() }; });
    markSeg();
  } else {
    mapEl.replaceChildren(h("p", { class: "map-msg" }, "全体の地図を読み込めませんでした。右の一覧から系統を選べます。"));
  }

  return () => { if (map) map.remove(); };
}
