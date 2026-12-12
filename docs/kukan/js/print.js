// 印刷の3枚：行路表の添え紙（A4 縦）、車内の掲示（A4 横）、停留所の掲示（A4 縦）。
// 長い系統は紙を何枚かに分ける。上の3つの関数は DOM に触らない（テストから読む）。
import { segmentStatus, STATUS_LABEL } from "./calc.js";
import { segKey } from "./edits.js";
import { bandStyle, lineSample, renderBand } from "./band.js";
import { h, s } from "./dom.js";
import { loadIndex, loadMeta, loadPattern, loadStops, getEdits } from "./data.js";
import { getSettings } from "./settings.js";

export const CONTACT_URL = "https://github.com/yuichi916/tochi-kioku-karte/issues";
export const NOTICE = "この紙は想定にもとづく準備のための目安です。実際の地震では、揺れが収まりしだい、より高い所へ逃げてください。";

const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export function printFooter(meta, settings) {
  const speed = settings.judgeSpeed === "slow" ? "ゆっくり 0.5m/秒" : "ふつう 1.0m/秒";
  const src = meta.sources.map((x) => `${x.name}（${x.version}）`).join("、");
  return `${NOTICE}　判定の前提：準備の時間 ${settings.prepMin}分・歩く速さ ${speed}・「余裕あり」は残り ${settings.okMin}分以上。`
    + `津波が来るまでの分は市町村ごとの最短（${meta.arrival.source}）。データ：${src}を加工して作成。`
    + `作成 ${ymd(new Date())}（データの作成 ${meta.built_at}）。問い合わせ：${CONTACT_URL}`;
}

export function stopRows(stopsJson, stopId, patternsById) {
  const st = stopsJson[stopId];
  if (!st) return [];
  const seen = new Set();
  const out = [];
  for (const { p, seg } of st.at || []) {
    if (seen.has(p) || !patternsById[p]) continue;
    const sg = patternsById[p].segments[seg];
    if (!sg) continue;
    seen.add(p);
    out.push({ pattern: patternsById[p], seg: sg });
  }
  return out;
}

export function groupByPlace(segs, picks) {
  const out = [];
  segs.forEach((seg, k) => {
    const key = picks[k] ? picks[k].id : null;
    const last = out[out.length - 1];
    if (last && last.key === key) last.b = k;
    else out.push({ a: k, b: k, key, cand: picks[k] || null });
  });
  return out;
}

// ---------- 紙と、紙を分ける仕組み ----------

const KIND = { shelter: "避難場所", outside: "浸水想定区域の外" };
const hs = (t) => String(t || "").replace(/;/g, "　");

function setPageSize(orientation) {
  let el = document.getElementById("page-size");
  if (!el) {
    el = document.createElement("style");
    el.id = "page-size";
    document.head.append(el);
  }
  el.textContent = `@page { size: A4 ${orientation}; margin: 0; }`;
}

function toolbar(back, note) {
  return h("div", { class: "print-tools" },
    h("button", { type: "button", class: "btn", onclick: () => window.print() }, "印刷する"),
    h("a", { class: "btn", href: back }, "もどる"),
    h("p", { class: "fine" }, note));
}

// slots: 1枚の紙の中で、上から順に詰める欄の数（車内の掲示は左右の2欄）
function makePager(container, { orientation, head, footer, slots = 1, slotWrap }) {
  const pages = [];
  function newPage() {
    const n = pages.length;
    const body = h("div", { class: "pg-body" });
    const slotEls = [];
    for (let k = 0; k < slots; k++) slotEls.push(slotWrap ? slotWrap() : h("div", { class: "pg-slot" }));
    body.append(...slotEls.map((x) => x.el || x));
    const num = h("span", { class: "pg-num" });
    const paper = h("article", { class: `paper ${orientation}` },
      h("div", { class: "paper-in" }, head(n), body, h("footer", { class: "pg-foot" }, h("p", {}, footer), num)));
    container.append(paper);
    const page = { paper, body, slots: slotEls, slot: 0, num };
    pages.push(page);
    return page;
  }
  let page = newPage();
  const target = (pg) => (pg.slots[pg.slot].fill || pg.slots[pg.slot]);
  const over = (pg) => pg.body.scrollHeight > pg.body.clientHeight || [...pg.body.querySelectorAll(".pg-slot")].some((x) => x.scrollHeight > x.clientHeight);
  return {
    add(el) {
      target(page).append(el);
      if (!over(page)) return;
      if (target(page).children.length === 1 && page.slot === 0 && pages.length > 1) return; // 1つで紙を超えるものはそのまま
      el.remove();
      if (page.slot + 1 < page.slots.length) page.slot += 1;
      else page = newPage();
      target(page).append(el);
    },
    finish() {
      pages.forEach((pg, k) => (pg.num.textContent = pages.length > 1 ? `${k + 1} / ${pages.length}` : ""));
      return pages;
    },
  };
}

function statusesOf(pat, store, settings) {
  return pat.segments.map((seg, i) => segmentStatus(seg, store.get(segKey(pat.id, i))?.choice ?? 0, settings));
}

function terminalBand(pat, statuses, width) {
  return h("div", { class: "pg-band" },
    renderBand(pat, statuses.map((x) => x.status), { compact: true, width }),
    h("p", { class: "pg-ends" }, h("span", {}, `${pat.stops[0].name}（始発）`), h("span", {}, `${pat.stops[pat.stops.length - 1].name}（終点）`)));
}

// ---------- 行路表の添え紙（A4 縦） ----------

export async function renderGyoro(view, id, isCurrent) {
  const [meta, pat, index] = await Promise.all([loadMeta(), loadPattern(id), loadIndex()]);
  if (!isCurrent()) return null;
  const settings = getSettings();
  const store = getEdits();
  const st = statusesOf(pat, store, settings);
  const entry = index.patterns.find((p) => p.id === id) || {};
  const name = (sid) => (pat.stops.find((x) => x.id === sid) || {}).name || sid;
  setPageSize("portrait");
  const papers = h("div", { class: "papers" });
  view.replaceChildren(h("div", { class: "print-wrap" },
    toolbar(`#/p/${id}`, "A4 縦。紙の大きさは「A4」、余白は「なし」か「既定」で印刷してください。"), papers));
  await document.fonts.ready;

  const head = (n) => n === 0
    ? h("header", { class: "pg-head" },
      h("p", { class: "pg-kind" }, "行路表の添え紙　津波のときの逃げる先"),
      h("h1", {}, pat.route_name, h("span", {}, hs(pat.headsign))),
      h("p", { class: "pg-sub" }, `平日 ${entry.trips_per_day?.weekday ?? 0} 便・停留所 ${pat.stops.length}・作成 ${ymd(new Date())}`),
      terminalBand(pat, st, 700))
    : h("header", { class: "pg-head cont" }, h("p", { class: "pg-kind" }, `${pat.route_name}　${hs(pat.headsign)}（続き）`));
  const slotWrap = () => {
    const tbody = h("tbody");
    const el = h("div", { class: "pg-slot" }, h("table", { class: "pt" },
      h("thead", {}, h("tr", {}, h("th", {}, "区間"), h("th", {}, "逃げる先・方角・道のり"), h("th", { class: "num" }, "歩いて"), h("th", {}, "判定"), h("th", {}, "注記"))),
      tbody));
    return { el, fill: tbody };
  };
  const pager = makePager(papers, { orientation: "portrait", head, footer: printFooter(meta, settings), slotWrap });

  let i = 0;
  while (i < pat.segments.length) {
    if (st[i].status === "none") {
      let j = i;
      while (j + 1 < pat.segments.length && st[j + 1].status === "none") j++;
      pager.add(h("tr", { class: "dry" }, h("td", {}, `${i + 1}${j > i ? `〜${j + 1}` : ""}　${name(pat.segments[i].from)} → ${name(pat.segments[j].to)}`),
        h("td", { colspan: 4 }, "浸水の想定なし")));
      i = j + 1;
      continue;
    }
    const seg = pat.segments[i];
    const x = st[i];
    const note = store.get(segKey(id, i))?.note || "";
    pager.add(h("tr", { class: `st-${x.status}` },
      h("td", {}, h("b", {}, `${i + 1}`), `　${name(seg.from)} → ${name(seg.to)}`),
      h("td", {}, x.cand ? `${x.cand.name}（${x.cand.bearing}・${x.cand.dist_m}m）` : "見つからない（要確認）"),
      h("td", { class: "num" }, x.cand ? `${Math.ceil(x.walkNormal)}・${Math.ceil(x.walkSlow)}分` : "—"),
      h("td", { class: "judge" }, lineSample(x.status, 22), STATUS_LABEL[x.status]),
      h("td", { class: "note" }, note)));
    i++;
  }
  pager.finish();
  return () => document.getElementById("page-size")?.remove();
}

// ---------- 車内の掲示（A4 横） ----------

function bigBand(pat, statuses, groups, width) {
  const n = statuses.length;
  const pad = 16;
  const step = (width - pad * 2) / Math.max(1, n);
  const x = (k) => pad + step * k;
  const y = 46;
  const svg = s("svg", { class: "band big", width, height: 60, viewBox: `0 0 ${width} 60`, role: "img", "aria-label": "路線の帯と、区切りの番号" });
  statuses.forEach((stt, i) => {
    const b = bandStyle(stt);
    svg.append(s("line", { x1: x(i), y1: y, x2: x(i + 1), y2: y, stroke: b.stroke, "stroke-width": b.width + 1, "stroke-dasharray": b.dash,
      "stroke-linecap": stt === "nocand" ? "round" : "butt" }));
  });
  for (let k = 0; k <= n; k++) {
    const end = k === 0 || k === n;
    svg.append(s("circle", { cx: x(k), cy: y, r: end ? 5 : 2.4, fill: "#fff", stroke: "#111", "stroke-width": end ? 2 : 1 }));
  }
  groups.forEach((g) => {
    if (!g.no) return;
    const cx = (x(g.a) + x(g.b + 1)) / 2;
    const top = g.no % 2 === 1 ? 2 : 20; // 番号どうしが重ならないよう、上下2列に互い違いに置く
    const on = g.cand && g.cand.kind === "shelter";
    svg.append(s("line", { x1: cx, y1: top + 15, x2: cx, y2: y - 4, stroke: "#00843d", "stroke-width": 0.8 }));
    svg.append(s("rect", { x: cx - 9, y: top, width: 18, height: 15, fill: on ? "#00843d" : "#fff", stroke: "#00843d", "stroke-width": 1.3 }));
    svg.append(s("text", { x: cx, y: top + 11.5, "text-anchor": "middle", "font-size": 10.5, "font-weight": 700, fill: on ? "#fff" : "#00843d" }, g.no));
  });
  return svg;
}

export async function renderShanai(view, id, isCurrent) {
  const [meta, pat] = await Promise.all([loadMeta(), loadPattern(id)]);
  if (!isCurrent()) return null;
  const settings = getSettings();
  const store = getEdits();
  const st = statusesOf(pat, store, settings);
  const picks = st.map((x) => (x.status === "none" ? null : x.cand || { id: "nocand", name: "見つからない（要確認）", kind: "none" }));
  const groups = groupByPlace(pat.segments, picks);
  let no = 0;
  groups.forEach((g) => { if (g.cand) g.no = ++no; });
  const name = (k) => pat.stops[k].name;
  setPageSize("landscape");
  const papers = h("div", { class: "papers" });
  view.replaceChildren(h("div", { class: "print-wrap" },
    toolbar(`#/p/${id}`, "A4 横。車内の扉の近くに貼る想定です。続けて同じ逃げる先になる区間は、ひとまとめにしています。"), papers));
  await document.fonts.ready;

  const head = (n) => h("header", { class: n === 0 ? "pg-head" : "pg-head cont" },
    h("p", { class: "pg-kind" }, n === 0 ? "このバスが走っている間に大きく揺れたら" : `${pat.route_name}　${hs(pat.headsign)}（続き）`),
    n === 0 ? h("h1", {}, pat.route_name, h("span", {}, hs(pat.headsign))) : null,
    n === 0 ? h("p", { class: "pg-lead" }, "揺れが収まったら、運転士の案内で降りて、下の逃げる先へ歩いてください。番号は帯の区切りです。") : null,
    bigBand(pat, st.map((x) => x.status), groups, 1040),
    h("p", { class: "pg-ends" }, h("span", {}, `${name(0)}（始発）`), h("span", {}, `${name(pat.stops.length - 1)}（終点）`)));
  const pager = makePager(papers, { orientation: "landscape", head, footer: printFooter(meta, settings), slots: 3 });

  for (const g of groups) {
    const span = `${name(g.a)} → ${name(g.b + 1)}`;
    if (!g.cand) {
      pager.add(h("div", { class: "sh-item dry" }, h("p", { class: "sh-span" }, span), h("p", {}, "浸水の想定なし")));
      continue;
    }
    const worst = st.slice(g.a, g.b + 1).reduce((acc, x) => (x.margin !== null && (acc === null || x.margin < acc.margin) ? x : acc), null);
    pager.add(h("div", { class: "sh-item" },
      h("p", { class: "sh-span" }, h("b", { class: `sh-no${g.cand.kind === "shelter" ? " on" : ""}` }, g.no), span),
      h("p", { class: "sh-to" }, g.cand.name,
        g.cand.kind === "shelter" ? h("span", {}, `避難場所・${g.cand.bearing}へ`) : g.cand.kind === "outside" ? h("span", {}, `${g.cand.bearing}へ`) : null),
      worst ? h("p", { class: "sh-judge" }, lineSample(worst.status, 26), STATUS_LABEL[worst.status],
        worst.cand ? `　遠い所から ${worst.cand.dist_m}m・約 ${Math.ceil(worst.walkNormal)}分` : "") : null));
  }
  pager.finish();
  return () => document.getElementById("page-size")?.remove();
}

// ---------- 停留所の掲示（A4 縦） ----------

// 停留所の掲示の中身（印刷と「乗る前に見ておく」の画面で同じものを使う）。stopIds は同じ停留所の標柱たち
export async function stopSheet(stops, stopIds) {
  const at = stopIds.flatMap((sid) => (stops[sid] && stops[sid].at) || []);
  const ids = [...new Set(at.map((x) => x.p))];
  const pats = await Promise.all(ids.map((pid) => loadPattern(pid)));
  const byId = Object.fromEntries(pats.map((p) => [p.id, p]));
  const settings = getSettings();
  const store = getEdits();
  const rows = stopRows({ here: { at } }, "here", byId).map((r) => {
    const x = segmentStatus(r.seg, store.get(segKey(r.pattern.id, r.seg.i))?.choice ?? 0, settings);
    return { ...r, x };
  });
  // 同じ逃げる先になる系統は1行にまとめる
  const merged = [];
  for (const r of rows) {
    const key = r.x.status === "none" ? "none" : r.x.cand ? r.x.cand.id : "nocand";
    const found = merged.find((m) => m.key === key);
    const label = r.pattern.route_name || "（名前なし）";
    if (found) {
      if (!found.routes.includes(label)) found.routes.push(label);
      if (r.x.margin !== null && (found.x.margin === null || r.x.margin < found.x.margin)) found.x = r.x;
    } else merged.push({ key, routes: [label], x: r.x, seg: r.seg });
  }
  return { rows, merged, wet: merged.filter((m) => m.key !== "none"), settings };
}

export async function renderStop(view, stopId, isCurrent) {
  const [meta, stops] = await Promise.all([loadMeta(), loadStops()]);
  const stop = stops[stopId];
  if (!stop) {
    if (isCurrent()) view.replaceChildren(h("section", { class: "sheet" }, h("p", {}, "この停留所は見つかりませんでした。"), h("p", {}, h("a", { href: "#/" }, "系統の一覧へ"))));
    return null;
  }
  const { rows, wet, settings } = await stopSheet(stops, [stopId]);
  if (!isCurrent()) return null;
  setPageSize("portrait");
  const papers = h("div", { class: "papers" });
  const back = rows[0] ? `#/p/${rows[0].pattern.id}` : "#/";
  view.replaceChildren(h("div", { class: "print-wrap" }, toolbar(back, "A4 縦。停留所の標柱や待合所に貼る想定です。"), papers));
  await document.fonts.ready;

  const mapEl = h("div", { class: "stop-map" });
  const head = (n) => h("header", { class: "pg-head" },
    h("p", { class: "pg-kind" }, n === 0 ? "この停留所の近くで揺れたら" : "この停留所の近くで揺れたら（続き）"),
    h("h1", { class: "stop-name" }, stop.name, h("span", {}, "停留所")),
    n === 0 ? h("div", { class: "stop-top" }, mapEl,
      h("p", { class: "pg-lead" }, wet.length
        ? `揺れが収まったら、下の逃げる先へ歩いてください。津波が来るまでの分は、市町村の中で一番早く津波が来る海岸の時間です。`
        : "この停留所のまわりの区間は、浸水の想定がありません。それでも、揺れが収まったら高い所を確かめてください。")) : null);
  const slotWrap = () => {
    const tbody = h("tbody");
    const el = h("div", { class: "pg-slot" }, h("table", { class: "pt big" },
      h("thead", {}, h("tr", {}, h("th", {}, "逃げる先・方角"), h("th", { class: "num" }, "道のり"), h("th", { class: "num" }, "歩いて"), h("th", { class: "num" }, "津波まで"), h("th", {}, "系統"))),
      tbody));
    return { el, fill: tbody };
  };
  const pager = makePager(papers, { orientation: "portrait", head, footer: printFooter(meta, settings), slotWrap });
  wet.forEach((m, k) => {
    const c = m.x.cand;
    pager.add(h("tr", { class: `st-${m.x.status}` },
      h("td", {}, h("b", { class: "sh-no on" }, k + 1), c ? `${c.name}` : "見つからない（要確認）", c ? h("span", { class: "dir" }, `${KIND[c.kind]}・${c.bearing}へ`) : null),
      h("td", { class: "num" }, c ? `${c.dist_m}m` : "—"),
      h("td", { class: "num" }, c ? `約 ${Math.ceil(m.x.walkNormal)}分` : "—", c ? h("span", { class: "dir" }, `ゆっくり ${Math.ceil(m.x.walkSlow)}分`) : null),
      h("td", { class: "num" }, `${m.seg.arrival_min}分`),
      h("td", { class: "routes" }, m.routes.join("、"))));
  });
  pager.finish();

  if (window.L) {
    const L = window.L;
    const map = L.map(mapEl, { zoomControl: false, dragging: false, scrollWheelZoom: false, doubleClickZoom: false, boxZoom: false, keyboard: false, touchZoom: false, attributionControl: true });
    L.tileLayer("https://cyberjapandata.gsi.go.jp/xyz/pale/{z}/{x}/{y}.png", { attribution: "地理院タイル", maxZoom: 18 }).addTo(map);
    const pts = [[stop.lat, stop.lon]];
    L.marker([stop.lat, stop.lon], { icon: L.divIcon({ className: "pin-stop", html: "停", iconSize: [22, 22] }) }).addTo(map);
    wet.forEach((m, k) => {
      if (!m.x.cand) return;
      pts.push([m.x.cand.lat, m.x.cand.lon]);
      L.marker([m.x.cand.lat, m.x.cand.lon], { icon: L.divIcon({ className: `pin pin-${m.x.cand.kind} on`, html: `${k + 1}`, iconSize: [22, 22] }) }).addTo(map);
    });
    if (pts.length > 1) map.fitBounds(pts, { padding: [28, 28], maxZoom: 16 });
    else map.setView(pts[0], 16);
    return () => { map.remove(); document.getElementById("page-size")?.remove(); };
  }
  return () => document.getElementById("page-size")?.remove();
}
