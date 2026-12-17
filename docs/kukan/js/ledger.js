// 系統の区間台帳（#/p/<id>）と、一覧・地図の画面と共通の計算。
// 上の2つの関数（briefStatuses・ledgerSummary）は DOM に触らない。テストから読む。
import { segmentStatus, STATUS_LABEL, isCheck } from "./calc.js";
import { segKey, applicable, resolveEdit } from "./edits.js";
import { bandStyle, lineSample, renderBand } from "./band.js";
import { h } from "./dom.js";
import { loadIndex, loadMeta, loadPattern, loadOverview, getEdits } from "./data.js";
import { getSettings } from "./settings.js";
import { premiseForm, legend, purposeLine, stepsGuide, routeBoard, premiseDisclosure, disclosure } from "./chrome.js";
import { routeCode, routeName, destShort, originLabel, shareCounts, patternStopNames, lookAlikeLabels } from "./overview.js";

// 前提を変えて画面を作り直しても、同じ系統なら、開いた行・紙の欄・地図の位置をそのままにする
const patMemo = { id: null, open: null, printOpen: false, view: null };

export { premiseForm, legend };

// ---------- 計算（純粋な関数） ----------

// brief：[到達時間, 候補の道のり, 走る分, 浸水するか(1/0)]。古い形（3つ）は到達時間のあるなしで浸水を見る
const briefSeg = (b) => ({ arrival_min: b[0], cands: b[1].map((d) => ({ dist_m: d })), ...(b.length > 3 ? { depth: b[3] ? "浸水" : null } : {}) });

export function briefStatuses(p, edits, settings) {
  return p.brief.map((b, i) => segmentStatus(briefSeg(b), resolveEdit(edits[segKey(p.id, i)], briefSeg(b)).idx, settings).status);
}

export function ledgerSummary(index, edits, settings) {
  const perPattern = {};
  const perTrip = index.riders?.bus?.riders_per_trip ?? null;
  let riders = 0;
  for (const p of index.patterns) {
    const r = { late: 0, tight: 0, nocand: 0, lateRunMin: 0 };
    briefStatuses(p, edits, settings).forEach((st, i) => {
      const k = isCheck(st) ? "nocand" : st; // 要確認（逃げる先・到達時間が分からない）は間に合わないと同じに数える
      if (k === "late" || k === "tight" || k === "nocand") r[k] += 1;
      if (k === "late" || k === "nocand") r.lateRunMin += p.brief[i][2] ?? 0;
    });
    r.lateRunMin = Math.round(r.lateRunMin * 10) / 10;
    perPattern[p.id] = r;
    if (perTrip !== null && p.feed === "bus" && r.late + r.nocand > 0) riders += (p.trips_per_day?.weekday ?? 0) * perTrip;
  }
  return { perPattern, ridersLateDaily: perTrip === null ? null : riders };
}

export function patternsFromIndex(index) {
  return Object.fromEntries(index.patterns.map((p) => [p.id, { segments: p.brief.map((b) => ({ cands: b[1] })) }]));
}

// ---------- 表示の小さな部品 ----------

export const FEED_LABEL = { bus: "路線バス", tram: "路面電車" };
export const KIND_LABEL = { shelter: "避難場所", outside: "浸水想定区域の外" };
export const headsignText = (s) => String(s || "").replace(/;/g, "　");

export function shortDepth(label) {
  if (!label) return "—";
  return label.replace(/m以上\s*～\s*/, "〜").replace(/m未満/, "m");
}

export const ceilMin = (x) => `${Math.ceil(x)}`;
// 余裕は 0.1 分の下へ切り捨てて見せる。判定より良く見せない（-0.02 を +0.0、4.96 を +5.0 としない）
export function signedMin(m) {
  let v = Math.floor(m * 10 + 1e-9) / 10;
  if (m < 0 && v >= 0) v = -0.1;
  return v >= 0 ? `+${v.toFixed(1)}` : `−${Math.abs(v).toFixed(1)}`;
}

function sourceLine(meta) {
  const find = (word) => meta.sources.find((x) => x.name.includes(word));
  const a40 = find("A40");
  const shel = find("指定緊急避難場所");
  const gtfs = meta.sources.filter((x) => x.name.includes("GTFS")).map((x) => `${x.name.replace("とさでん交通 ", "")}（${x.version}）`);
  return `浸水の深さ：${a40 ? a40.version : "—"}。避難場所：${shel ? shel.version : "—"}。時刻表：${gtfs.join("・")}。`;
}

// ---------- 系統の区間台帳 ----------

export const PALE = "https://cyberjapandata.gsi.go.jp/xyz/pale/{z}/{x}/{y}.png";
export const GSI_ATTR = '<a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank" rel="noopener">地理院タイル</a>';

export function mapStyle(status) {
  if (status === "none") return { color: "#23241f", weight: 2, dashArray: "3 5", opacity: 0.55, lineCap: "butt" };
  const st = bandStyle(status);
  return { color: st.stroke, weight: st.width + 1, dashArray: st.dash, opacity: 0.95, lineCap: isCheck(status) ? "round" : "butt" };
}

function dryRuns(statuses) {
  const out = [];
  let i = 0;
  while (i < statuses.length) {
    if (statuses[i] === "none") {
      let j = i;
      while (j + 1 < statuses.length && statuses[j + 1] === "none") j++;
      out.push({ dry: true, a: i, b: j });
      i = j + 1;
    } else {
      out.push({ dry: false, a: i, b: i });
      i++;
    }
  }
  return out;
}

export async function renderPattern(view, id, isCurrent) {
  const [index, meta, pat] = await Promise.all([loadIndex(), loadMeta(), loadPattern(id)]);
  let ov = null;
  try {
    ov = await loadOverview();
  } catch {
    ov = null; // 始発の名前がなくても、系統の画面は使える
  }
  if (!isCurrent()) return null;
  const entry = index.patterns.find((p) => p.id === id) || { feed: pat.feed, route_name: pat.route_name, headsign: pat.headsign };
  const info = ov?.patterns?.[id];
  const settings = getSettings();
  const store = getEdits();
  const segs = pat.segments;
  const stopName = (sid) => (pat.stops.find((x) => x.id === sid) || {}).name || sid;
  const choiceOf = (i) => resolveEdit(store.get(segKey(id, i)), segs[i]).idx;
  const staleOf = (i) => resolveEdit(store.get(segKey(id, i)), segs[i]).stale;
  const statusAll = () => segs.map((seg, i) => segmentStatus(seg, choiceOf(i), settings));
  let st = statusAll();
  if (patMemo.id !== id) Object.assign(patMemo, { id, open: null, printOpen: false, view: null });
  let open = Number.isInteger(patMemo.open) && patMemo.open < segs.length ? patMemo.open : null; // 詳しい行を開いている区間（地図で選んでいる区間と同じ）
  let printOpen = patMemo.printOpen;

  const guideBox = h("div", {});
  const tally = h("p", { class: "tally" });
  const staleEl = h("p", { class: "notice", role: "status" });
  const bandBox = h("div", { class: "band-wrap" });
  const tbody = h("tbody");
  const ioMsg = h("p", { class: "io-msg", role: "status" });
  const mapEl = h("div", { class: "map pat-map" });
  let map = null;
  let lines = [];
  let marks = null;
  let halo = null;

  function openRow(i, scroll) {
    open = open === i && !scroll ? null : i;
    patMemo.open = open;
    refresh();
    if (scroll && open !== null) {
      const row = tbody.querySelector(`tr[data-seg="${i}"]`);
      if (row) row.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  }

  function drawGuide() {
    guideBox.replaceChildren(stepsGuide(printOpen ? 3 : 2, { patternId: id, onPrint: showPrint }));
  }

  function drawTally() {
    const wet = st.filter((x) => x.status !== "none").length;
    const c = shareCounts(st.map((x) => x.status));
    tally.replaceChildren(`浸水する区間 ${wet} / ${segs.length} のうち、間に合わない `, h("b", {}, `${c.bad}`),
      `・ぎりぎり ${c.tight}（揺れてから ${settings.prepMin} 分で歩き出すとき）`);
    // 前のデータで決めた逃げる先が、作り直しで無くなった直し。黙って別の逃げる先にしない
    const staleN = segs.filter((seg, i) => store.get(segKey(id, i)) && staleOf(i)).length;
    staleEl.textContent = staleN ? `前のデータで決めた逃げる先が見つからない直しが ${staleN} 件あります。いまは 1 番の候補で判定しています。選び直してください。` : "";
  }

  function drawBand() {
    const width = Math.max(240, bandBox.clientWidth || 600);
    const svg = renderBand(pat, st.map((x) => x.status), { slim: true, width, selected: open });
    svg.querySelectorAll(".band-seg").forEach((g) => {
      const i = Number(g.dataset.seg);
      g.addEventListener("click", () => openRow(i, true));
      g.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openRow(i, true); } });
    });
    bandBox.replaceChildren(svg);
  }

  function detailRow(i) {
    const seg = segs[i];
    const s = st[i];
    const key = segKey(id, i);
    const ed = store.get(key);
    const item = (k, v) => [h("dt", {}, k), h("dd", {}, v)];
    return h("tr", { class: "detail" }, h("td", { colspan: 4 },
      h("dl", { class: "dd" },
        item("浸水の深さ", shortDepth(seg.depth)),
        item("津波まで", seg.arrival_min === null || seg.arrival_min === undefined ? "分からない" : `${seg.arrival_min} 分（${seg.muni ? seg.muni.replace(/^.+郡/, "") : ""}）`),
        item("余裕", s.margin === null ? "—" : `${signedMin(s.margin)} 分`),
        item("歩いて", s.cand ? `ふつう ${ceilMin(s.walkNormal)} 分・ゆっくり ${ceilMin(s.walkSlow)} 分（道のり ${s.cand.dist_m}m）` : "—")),
      h("div", { class: "dd-edit" },
        seg.cands.length ? h("label", { class: "dd-f" }, h("span", {}, "逃げる先を選ぶ"),
          h("select", { "aria-label": `${i + 1} の逃げる先`, onchange: (e) => { const k = Number(e.target.value); store.setChoice(key, k, seg.cands[k]); st = statusAll(); refresh(); } },
            seg.cands.map((c, k) => h("option", { value: k, selected: k === choiceOf(i) },
              `${k + 1}. ${c.name}（${KIND_LABEL[c.kind] || c.kind}・${c.bearing}・${c.dist_m}m）`)))) : null,
        h("label", { class: "dd-f" }, h("span", {}, "注記"),
          staleOf(i) && ed?.note ? h("small", { class: "stale-note" }, "前のデータのときの注記です（逃げる先が変わりました）") : null,
          h("input", { type: "text", maxlength: 200, value: ed?.note || "", placeholder: "例：歩道橋は使わない",
            "aria-label": `${i + 1} の注記`, onchange: (e) => { store.setNote(key, e.target.value, seg.cands[choiceOf(i)]); refresh(); } })))));
  }

  function drawRows() {
    const speedKey = settings.judgeSpeed === "slow" ? "walkSlow" : "walkNormal";
    const rows = [];
    for (const run of dryRuns(st.map((x) => x.status))) {
      if (run.dry) {
        const n = run.b - run.a + 1;
        rows.push(h("tr", { class: "dry" },
          h("td", { class: "c-seg" }, h("span", { class: "no" }, n > 1 ? `${run.a + 1}〜${run.b + 1}` : `${run.a + 1}`),
            `${stopName(segs[run.a].from)} → ${stopName(segs[run.b].to)}`),
          h("td", { colspan: 3 }, n > 1 ? `浸水の想定なし（${n} 区間）` : "浸水の想定なし")));
        continue;
      }
      const i = run.a;
      const seg = segs[i];
      const s = st[i];
      const isOpen = i === open;
      rows.push(h("tr", { "data-seg": i, class: `wet st-${s.status}${isOpen ? " sel" : ""}`, tabindex: 0, "aria-expanded": isOpen ? "true" : "false",
        onclick: () => openRow(i, false),
        onkeydown: (e) => { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); openRow(i, false); } } },
        h("td", { class: "c-seg" }, h("span", { class: "no" }, `${i + 1}`), `${stopName(seg.from)} → ${stopName(seg.to)}`),
        h("td", { class: "c-cand" }, s.cand
          ? [h("span", { class: "cn" }, s.cand.name), h("span", { class: "hs" }, `${s.cand.bearing}・${s.cand.dist_m}m`)]
          : "見つからない（要確認）"),
        h("td", { class: "num" }, s.cand ? `${ceilMin(s[speedKey])}` : "—", s.cand ? h("small", {}, "分") : null),
        h("td", { class: "c-judge" }, lineSample(s.status), STATUS_LABEL[s.status])));
      if (isOpen) rows.push(detailRow(i));
    }
    tbody.replaceChildren(...rows);
  }

  function drawMap() {
    if (!map) return;
    lines.forEach((ln, i) => ln.setStyle(mapStyle(st[i].status)));
    marks.clearLayers();
    if (halo) { halo.remove(); halo = null; }
    if (open === null) return;
    const seg = segs[open];
    const L = window.L;
    halo = L.polyline(seg.line.map(([lon, lat]) => [lat, lon]), { color: "#23241f", weight: 16, opacity: 0.18, interactive: false }).addTo(map);
    halo.bringToBack();
    if (!seg.worst) return;
    L.marker([seg.worst.lat, seg.worst.lon], {
      icon: L.divIcon({ className: "pin-x", html: "×", iconSize: [18, 18] }), keyboard: false,
    }).bindTooltip("この区間でいちばん条件の悪い点").addTo(marks);
    const chosen = choiceOf(open);
    seg.cands.forEach((c, k) => {
      L.marker([c.lat, c.lon], {
        icon: L.divIcon({ className: `pin pin-${c.kind}${k === chosen ? " on" : ""}`, html: `${k + 1}`, iconSize: [22, 22] }),
        zIndexOffset: k === chosen ? 500 : 0,
      }).bindTooltip(h("span", {}, `${k + 1}. ${c.name}（道のり ${c.dist_m}m）`)).addTo(marks);
    });
  }

  // 描きなおすと行と帯の要素が入れ替わるので、キーボードの位置を同じ行・同じ区間・開いた行の select へ戻す
  function focusTarget() {
    const ae = document.activeElement;
    if (!ae || ae === document.body) return null;
    if (tbody.contains(ae)) {
      if (ae.tagName === "SELECT") return { kind: "select" };
      if (ae.tagName === "INPUT") return null;
      const tr = ae.closest("tr[data-seg]");
      return tr ? { kind: "row", seg: tr.dataset.seg } : null;
    }
    if (bandBox.contains(ae)) {
      const g = ae.closest(".band-seg");
      return g ? { kind: "band", seg: g.dataset.seg } : null;
    }
    return null;
  }

  function refresh() {
    const keep = focusTarget();
    drawTally();
    drawBand();
    drawRows();
    drawMap();
    let el = null;
    if (keep?.kind === "row") el = tbody.querySelector(`tr[data-seg="${keep.seg}"]`);
    else if (keep?.kind === "select") el = tbody.querySelector("tr.detail select");
    else if (keep?.kind === "band") el = bandBox.querySelector(`.band-seg[data-seg="${keep.seg}"]`);
    if (el) el.focus({ preventScroll: true });
  }

  const printBox = h("div", { class: "print-menu", hidden: !printOpen },
    h("a", { class: "btn", href: `#/print/gyoro/${id}` }, "行路表の添え紙"),
    h("a", { class: "btn", href: `#/print/shanai/${id}` }, "車内の掲示"),
    h("label", { class: "btn stop-pick" }, "停留所の掲示",
      h("select", { "aria-label": "掲示を作る停留所", onchange: (e) => { if (e.target.value) location.hash = `#/print/stop/${e.target.value}`; } },
        h("option", { value: "" }, "選ぶ…"), pat.stops.map((x) => h("option", { value: x.id }, x.name)))));

  function showPrint() {
    printOpen = true;
    patMemo.printOpen = true;
    printBox.hidden = false;
    drawGuide();
    printBox.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }

  async function onImport(e) {
    const file = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!file) return;
    const res = store.importJSON(await file.text());
    if (!res.ok) {
      ioMsg.textContent = res.error;
      return;
    }
    const { skipped } = applicable(store.all(), patternsFromIndex(index));
    ioMsg.textContent = `${res.count} 件の直しを取り込みました。` + (skipped ? `このデータにない区間の直し ${skipped} 件は使っていません。` : "");
    st = statusAll();
    refresh();
  }

  function onExport() {
    const blob = new Blob([store.exportJSON()], { type: "application/json" });
    const d = new Date();
    const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
    const a = h("a", { href: URL.createObjectURL(blob), download: `kukan-naoshi-${ymd}.json` });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    ioMsg.textContent = "直しをファイルに書き出しました。ほかの端末では「直しを読み込む」で取り込めます。";
  }

  const fileInput = h("input", { type: "file", accept: ".json,application/json", class: "vh", id: "naoshi-file", onchange: onImport });
  const first = pat.stops[0]?.name || "";
  const last = pat.stops[pat.stops.length - 1]?.name || "";

  drawGuide();
  view.replaceChildren(h("section", { class: "pattern" },
    h("a", { class: "back", href: "#/" }, "← 地図へもどる"),
    purposeLine(),
    guideBox,
    routeBoard({ code: routeCode(entry), name: routeName(entry, info), dest: destShort(entry),
      origin: [originLabel(info), ov ? lookAlikeLabels(index.patterns, ov.patterns, patternStopNames(ov))[id] : ""].filter(Boolean).join("・") }),
    tally,
    premiseDisclosure(settings),
    staleEl,
    h("div", { class: "pat-grid" },
      h("div", { class: "pat-mapcol" }, h("div", { class: "map-row" }, mapEl)),
      h("div", { class: "pat-main" },
        h("div", { class: "band-ends" }, h("span", {}, first), h("span", {}, last)),
        bandBox,
        h("div", { class: "scroll" }, h("table", { class: "ruled segs4" },
          h("thead", {}, h("tr", {},
            h("th", {}, "区間"), h("th", {}, "逃げる先"),
            h("th", { class: "num" }, settings.judgeSpeed === "slow" ? "歩いて（ゆっくり）" : "歩いて"), h("th", {}, "判定"))),
          tbody)),
        h("p", { class: "fine" }, "行を押すと、逃げる先を選び直したり、注記を書いたりできます。"),
        h("div", { class: "tools" }, h("button", { type: "button", class: "btn primary", onclick: showPrint }, "③ 紙にする")),
        printBox,
        disclosure("直しを保存・読み込む", h("div", { class: "tools io" },
          h("button", { type: "button", class: "btn", onclick: onExport }, "直しを書き出す"),
          h("label", { class: "btn", for: "naoshi-file" }, "直しを読み込む"), fileInput, ioMsg), { key: "io" }),
        disclosure("この判定について", [
          h("p", { class: "plain" }, `${FEED_LABEL[pat.feed] || ""}・平日 ${entry.trips_per_day?.weekday ?? 0} 便・停留所 ${pat.stops.length}。`),
          h("p", { class: "plain" }, "津波が来るまでの分は、市町村ごとの最短の時間です。市内で一番早く津波が来る海岸の時間で見ています。方角と道のりは、区間の中で一番間に合いにくい所（地図の×）から測っています。",
            pat.shape_is_estimated ? "この系統の線は、停留所を結んだ目安です。" : ""),
          h("p", { class: "plain" }, "歩く時間は、道のり÷速さで出した目安です。余裕＝津波まで−（揺れてから歩き出すまで＋歩く時間）。逃げる先は国土地理院の指定緊急避難場所（津波）と浸水想定区域の外です。最新の指定は市町村に確かめてください。"),
          h("p", { class: "fine" }, sourceLine(meta))], { key: "about-judge" })))));

  if (window.L) {
    const L = window.L;
    map = L.map(mapEl, { scrollWheelZoom: false, zoomSnap: 0.5 });
    L.tileLayer(PALE, { attribution: GSI_ATTR, maxZoom: 18, minZoom: 8 }).addTo(map);
    lines = segs.map((seg, i) => L.polyline(seg.line.map(([lon, lat]) => [lat, lon]), mapStyle(st[i].status))
      .on("click", () => openRow(i, true)).addTo(map));
    marks = L.layerGroup().addTo(map);
    const Legend = L.Control.extend({ onAdd() {
      const el = legend();
      el.classList.add("map-legend");
      L.DomEvent.disableClickPropagation(el);
      return el;
    } });
    new Legend({ position: "bottomleft" }).addTo(map);
    if (patMemo.view) map.setView(patMemo.view.center, patMemo.view.zoom);
    else if (lines.length) map.fitBounds(L.featureGroup(lines).getBounds(), { padding: [18, 18] });
    map.on("moveend", () => { patMemo.view = { center: map.getCenter(), zoom: map.getZoom() }; });
  } else {
    mapEl.replaceChildren(h("p", { class: "map-msg" }, "地図を読み込めませんでした。表と路線の帯は使えます。"));
  }
  refresh();
  const onResize = () => { drawBand(); if (map) map.invalidateSize(); };
  window.addEventListener("resize", onResize);
  return () => {
    window.removeEventListener("resize", onResize);
    if (map) map.remove();
  };
}
