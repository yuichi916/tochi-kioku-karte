// 系統の一覧（#/）と、系統の区間台帳（#/p/<id>）。
// 上の2つの関数（briefStatuses・ledgerSummary）は DOM に触らない。テストから読む。
import { segmentStatus, STATUS_LABEL, isCheck } from "./calc.js";
import { segKey, applicable, resolveEdit } from "./edits.js";
import { bandStyle, lineSample, renderBand } from "./band.js";
import { h } from "./dom.js";
import { loadIndex, loadMeta, loadPattern, getEdits } from "./data.js";
import { getSettings, setSettings, SETTING_CHOICES } from "./settings.js";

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
export function signedMin(m) {
  const v = Math.round(m * 10) / 10;
  return v >= 0 ? `+${v.toFixed(1)}` : `−${Math.abs(v).toFixed(1)}`;
}

function sourceLine(meta) {
  const find = (word) => meta.sources.find((x) => x.name.includes(word));
  const a40 = find("A40");
  const shel = find("指定緊急避難場所");
  const gtfs = meta.sources.filter((x) => x.name.includes("GTFS")).map((x) => `${x.name.replace("とさでん交通 ", "")}（${x.version}）`);
  return `浸水の深さ：${a40 ? a40.version : "—"}。避難場所：${shel ? shel.version : "—"}。時刻表：${gtfs.join("・")}。`;
}

export function premiseForm(settings) {
  const sel = (key, label, unit, help) => h("label", { class: "pf" },
    h("span", { class: "pf-k" }, label),
    h("select", { onchange: (e) => setSettings({ [key]: Number(e.target.value) }) },
      SETTING_CHOICES[key].map((v) => h("option", { value: v, selected: v === settings[key] }, `${v}`))),
    h("span", { class: "pf-u" }, unit),
    help ? h("span", { class: "pf-h" }, help) : null);
  const speed = h("fieldset", { class: "pf" },
    h("legend", { class: "pf-k" }, "判定に使う速さ"),
    [["normal", "ふつう 1.0m/秒"], ["slow", "ゆっくり 0.5m/秒（高齢の人・車いす）"]].map(([v, t]) =>
      h("label", { class: "pf-r" },
        h("input", { type: "radio", name: "judgeSpeed", value: v, checked: settings.judgeSpeed === v,
          onchange: () => setSettings({ judgeSpeed: v }) }), t)));
  return h("form", { class: "premise", onsubmit: (e) => e.preventDefault() },
    h("p", { class: "premise-t" }, "判定の前提"),
    sel("prepMin", "揺れてから歩き出すまで", "分", "揺れが収まるのを待ち、扉を開けて声をかける時間"),
    speed,
    sel("okMin", "「余裕あり」とする残り", "分以上", null));
}

export function legend() {
  return h("p", { class: "legend" },
    ["late", "nocand", "tight", "ok", "none"].map((st) => h("span", { class: "lg" }, lineSample(st), STATUS_LABEL[st])));
}

// ---------- 系統の一覧 ----------

export async function renderList(view, isCurrent) {
  const [index, meta] = await Promise.all([loadIndex(), loadMeta()]);
  if (!isCurrent()) return;
  const settings = getSettings();
  const edits = getEdits().all();
  const sum = ledgerSummary(index, edits, settings);
  const wet = index.patterns.filter((p) => p.inundated_m > 0);
  const dry = index.patterns.filter((p) => !(p.inundated_m > 0));
  const bad = (p) => sum.perPattern[p.id].late + sum.perPattern[p.id].nocand;
  wet.sort((a, b) => bad(b) - bad(a) || sum.perPattern[b.id].tight - sum.perPattern[a.id].tight || b.inundated_m - a.inundated_m);
  const withLate = wet.filter((p) => bad(p) > 0).length;

  const rows = wet.map((p) => {
    const r = sum.perPattern[p.id];
    const go = () => (location.hash = `#/p/${p.id}`);
    return h("tr", { onclick: go },
      h("td", { class: "c-route" }, h("a", { href: `#/p/${p.id}`, onclick: (e) => e.stopPropagation() }, p.route_name || "（名前なし）"),
        h("span", { class: "hs" }, headsignText(p.headsign))),
      h("td", { class: "c-feed" }, p.feed === "tram" ? "電車" : "バス"),
      h("td", { class: "num" }, (p.inundated_m / 1000).toFixed(1), h("small", {}, "km")),
      h("td", { class: "num strong" }, r.late + r.nocand || "—"),
      h("td", { class: "num" }, r.tight || "—"),
      h("td", { class: "num" }, r.lateRunMin ? r.lateRunMin : "—", r.lateRunMin ? h("small", {}, "分") : null),
      h("td", { class: "num" }, p.trips_per_day?.weekday ?? 0),
      h("td", { class: "c-band" }, renderBand(p, briefStatuses(p, edits, settings), { compact: true, width: 132 })));
  });

  const riders = sum.ridersLateDaily === null ? null
    : h("p", { class: "tally" }, `間に合わない区間を通る便に乗っている人は、平日1日でのべ約 ${sum.ridersLateDaily.toLocaleString("ja-JP")} 人（目安）。`);

  view.replaceChildren(h("section", { class: "sheet" },
    h("header", { class: "sheet-head" },
      h("p", { class: "form-no" }, "様式 区-1", h("span", {}, "系統の一覧")),
      h("h2", {}, "浸水する区間を走る系統"),
      h("p", { class: "lead" }, "揺れたとき、乗客と一緒にどこへ歩くか。区間ごとに、近い逃げる先と、津波が来るまでの残りを並べました。間に合わない区間の多い順です。")),
    premiseForm(settings),
    h("p", { class: "tally" }, `${index.patterns.length} 系統のうち、浸水する区間を走るのは ${wet.length} 系統。そのうち ${withLate} 系統に「間に合わない」区間があります。`),
    riders,
    legend(),
    h("div", { class: "scroll" }, h("table", { class: "ruled list" },
      h("thead", {}, h("tr", {},
        h("th", {}, "系統・行き先"), h("th", {}, "種別"), h("th", { class: "num" }, "浸水する長さ"),
        h("th", { class: "num" }, "間に合わない区間"), h("th", { class: "num" }, "ぎりぎりの区間"),
        h("th", { class: "num" }, "間に合わない区間を走る時間（1便）"), h("th", { class: "num" }, "平日の便"), h("th", {}, "路線の帯"))),
      h("tbody", {}, rows))),
    dry.length ? h("details", { class: "dry-list" },
      h("summary", {}, `浸水の想定がない系統（${dry.length}）`),
      h("p", {}, dry.map((p) => `${p.route_name}（${headsignText(p.headsign)}）`).join("、"))) : null,
    h("p", { class: "fine" }, "津波が来るまでの分は、市町村ごとの最短の時間（市内で一番早く津波が来る海岸の時間）です。", sourceLine(meta))));
}

// ---------- 系統の区間台帳 ----------

const PALE = "https://cyberjapandata.gsi.go.jp/xyz/pale/{z}/{x}/{y}.png";
const GSI_ATTR = '<a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank" rel="noopener">地理院タイル</a>';

function mapStyle(status) {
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
  if (!isCurrent()) return null;
  const entry = index.patterns.find((p) => p.id === id) || {};
  const settings = getSettings();
  const store = getEdits();
  const segs = pat.segments;
  const stopName = (sid) => (pat.stops.find((x) => x.id === sid) || {}).name || sid;
  const choiceOf = (i) => resolveEdit(store.get(segKey(id, i)), segs[i]).idx;
  const staleOf = (i) => resolveEdit(store.get(segKey(id, i)), segs[i]).stale;
  const statusAll = () => segs.map((seg, i) => segmentStatus(seg, choiceOf(i), settings));
  let st = statusAll();
  let selected = segs.findIndex((s) => s.depth !== null);
  if (selected < 0) selected = null;

  const bandBox = h("div", { class: "band-wrap" });
  const tbody = h("tbody");
  const msg = h("p", { class: "io-msg", role: "status" });
  // 前のデータで決めた逃げる先が、作り直しで無くなった直し。黙って別の逃げる先にしない
  const staleN = segs.filter((seg, i) => store.get(segKey(id, i)) && resolveEdit(store.get(segKey(id, i)), seg).stale).length;
  if (staleN) msg.textContent = `前のデータで決めた逃げる先が見つからない直しが ${staleN} 件あります。いまは 1 番の候補で判定しています。選び直してください。`;
  const mapEl = h("div", { class: "map", id: "map" });
  let map = null;
  let lines = [];
  let marks = null;
  let halo = null;

  function select(i, scroll) {
    selected = i;
    refresh();
    if (scroll) {
      const row = tbody.querySelector(`tr[data-seg="${i}"]`);
      if (row) row.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  }

  function drawBand() {
    const width = Math.max(320, bandBox.clientWidth || 900);
    const svg = renderBand(pat, st.map((x) => x.status), { width, selected });
    svg.querySelectorAll(".band-seg").forEach((g) => {
      const i = Number(g.dataset.seg);
      g.addEventListener("click", () => select(i, true));
      g.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); select(i, true); } });
    });
    bandBox.replaceChildren(svg);
  }

  function drawRows() {
    const rows = dryRuns(st.map((x) => x.status)).map((run) => {
      if (run.dry) {
        const n = run.b - run.a + 1;
        return h("tr", { class: "dry" },
          h("td", { class: "c-seg" }, h("span", { class: "no" }, n > 1 ? `${run.a + 1}〜${run.b + 1}` : `${run.a + 1}`),
            `${stopName(segs[run.a].from)} → ${stopName(segs[run.b].to)}`),
          h("td", { colspan: 8 }, n > 1 ? `浸水の想定なし（${n} 区間）` : "浸水の想定なし"));
      }
      const i = run.a;
      const seg = segs[i];
      const s = st[i];
      const key = segKey(id, i);
      const ed = store.get(key);
      const cand = s.cand;
      return h("tr", { "data-seg": i, class: `wet st-${s.status}${i === selected ? " sel" : ""}`, onclick: (e) => {
        if (e.target.closest("select, input")) return;
        select(i, false);
      } },
        h("td", { class: "c-seg" }, h("span", { class: "no" }, `${i + 1}`), `${stopName(seg.from)} → ${stopName(seg.to)}`),
        h("td", {}, shortDepth(seg.depth)),
        h("td", { class: "num" }, seg.arrival_min ?? "—", h("small", {}, `分 ${seg.muni ? seg.muni.replace(/^.+郡/, "") : ""}`)),
        h("td", { class: "c-cand" }, seg.cands.length
          ? h("select", { "aria-label": `${i + 1} の逃げる先`, onchange: (e) => { const k = Number(e.target.value); store.setChoice(key, k, seg.cands[k]); st = statusAll(); refresh(); } },
            seg.cands.map((c, k) => h("option", { value: k, selected: k === choiceOf(i) },
              `${k + 1}. ${c.name}（${KIND_LABEL[c.kind] || c.kind}・${c.bearing}）`)))
          : "見つからない（要確認）"),
        h("td", { class: "num" }, cand ? `${cand.dist_m}` : "—", cand ? h("small", {}, "m") : null),
        h("td", { class: "num" }, cand ? `${ceilMin(s.walkNormal)}・${ceilMin(s.walkSlow)}` : "—", cand ? h("small", {}, "分") : null),
        h("td", { class: "num strong" }, s.margin === null ? "—" : signedMin(s.margin), s.margin === null ? null : h("small", {}, "分")),
        h("td", { class: "c-judge" }, lineSample(s.status), STATUS_LABEL[s.status]),
        h("td", { class: "c-note" }, staleOf(i) && ed?.note ? h("small", { class: "stale-note" }, "前のデータのときの注記（逃げる先が変わりました）") : null,
          h("input", { type: "text", maxlength: 200, value: ed?.note || "", placeholder: "例：歩道橋は使わない",
            "aria-label": `${i + 1} の注記`, onchange: (e) => { store.setNote(key, e.target.value, seg.cands[choiceOf(i)]); refresh(); } })));
    });
    tbody.replaceChildren(...rows);
  }

  function drawMap() {
    if (!map) return;
    lines.forEach((ln, i) => ln.setStyle(mapStyle(st[i].status)));
    marks.clearLayers();
    if (halo) { halo.remove(); halo = null; }
    if (selected === null) return;
    const seg = segs[selected];
    halo = window.L.polyline(seg.line.map(([lon, lat]) => [lat, lon]), { color: "#23241f", weight: 16, opacity: 0.12, interactive: false }).addTo(map);
    halo.bringToBack();
    if (!seg.worst) return;
    const L = window.L;
    L.marker([seg.worst.lat, seg.worst.lon], {
      icon: L.divIcon({ className: "pin-x", html: "×", iconSize: [18, 18] }), keyboard: false,
    }).bindTooltip("この区間でいちばん条件の悪い点").addTo(marks);
    const chosen = choiceOf(selected);
    seg.cands.forEach((c, k) => {
      L.marker([c.lat, c.lon], {
        icon: L.divIcon({ className: `pin pin-${c.kind}${k === chosen ? " on" : ""}`, html: `${k + 1}`, iconSize: [22, 22] }),
        zIndexOffset: k === chosen ? 500 : 0,
      }).bindTooltip(h("span", {}, `${k + 1}. ${c.name}（道のり ${c.dist_m}m）`)).addTo(marks);
    });
  }

  function refresh() {
    drawBand();
    drawRows();
    drawMap();
  }

  async function onImport(e) {
    const file = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!file) return;
    const res = store.importJSON(await file.text());
    if (!res.ok) {
      msg.textContent = res.error;
      return;
    }
    const { skipped } = applicable(store.all(), patternsFromIndex(index));
    msg.textContent = `${res.count} 件の直しを取り込みました。` + (skipped ? `このデータにない区間の直し ${skipped} 件は使っていません。` : "");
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
    msg.textContent = "直しをファイルに書き出しました。ほかの端末では「直しを読み込む」で取り込めます。";
  }

  const wetCount = segs.filter((s) => s.depth !== null).length;
  const fileInput = h("input", { type: "file", accept: ".json,application/json", class: "vh", id: "naoshi-file", onchange: onImport });

  view.replaceChildren(h("section", { class: "sheet" },
    h("header", { class: "sheet-head" },
      h("p", { class: "form-no" }, "様式 区-2", h("span", {}, "区間台帳"), h("a", { href: "#/" }, "一覧へもどる")),
      h("h2", {}, pat.route_name || "（名前なし）", h("span", { class: "hs" }, headsignText(pat.headsign))),
      h("p", { class: "facts" }, `${FEED_LABEL[pat.feed] || ""}・平日 ${entry.trips_per_day?.weekday ?? 0} 便・停留所 ${pat.stops.length}・浸水する区間 ${wetCount} / ${segs.length}`),
      h("p", { class: "caveat" }, "津波が来るまでの分は、市町村ごとの最短の時間です。市内で一番早く津波が来る海岸の時間で見ています。方角と道のりは、区間の中で一番間に合いにくい所（地図の×）から測っています。",
        pat.shape_is_estimated ? "この系統の線は、停留所を結んだ目安です。" : ""),
      h("p", { class: "fine" }, sourceLine(meta))),
    premiseForm(settings),
    h("div", { class: "map-row" }, mapEl),
    h("div", { class: "band-head" }, h("p", { class: "band-t" }, "路線の帯（左が始発）"), legend()),
    bandBox,
    h("div", { class: "tools" },
      h("a", { class: "btn", href: `#/print/gyoro/${id}` }, "行路表の添え紙"),
      h("a", { class: "btn", href: `#/print/shanai/${id}` }, "車内の掲示"),
      h("label", { class: "btn stop-pick" }, "停留所の掲示",
        h("select", { "aria-label": "掲示を作る停留所", onchange: (e) => { if (e.target.value) location.hash = `#/print/stop/${e.target.value}`; } },
          h("option", { value: "" }, "選ぶ…"), pat.stops.map((x) => h("option", { value: x.id }, x.name)))),
      h("button", { type: "button", class: "btn", onclick: onExport }, "直しを書き出す"),
      h("label", { class: "btn", for: "naoshi-file" }, "直しを読み込む"), fileInput, msg),
    h("div", { class: "scroll" }, h("table", { class: "ruled segs" },
      h("thead", {}, h("tr", {},
        h("th", {}, "区間"), h("th", {}, "浸水の深さ"), h("th", { class: "num" }, "津波まで"), h("th", {}, "逃げる先"),
        h("th", { class: "num" }, "道のり"), h("th", { class: "num" }, "歩いて（ふつう・ゆっくり）"),
        h("th", { class: "num" }, "余裕"), h("th", {}, "判定"), h("th", {}, "注記"))),
      tbody)),
    h("p", { class: "fine" }, "歩く時間は、道のり÷速さで出した目安です。余裕＝津波まで−（揺れてから歩き出すまで＋歩く時間）。逃げる先は国土地理院の指定緊急避難場所（津波）と浸水想定区域の外です。最新の指定は市町村に確かめてください。")));

  if (window.L) {
    const L = window.L;
    map = L.map(mapEl, { scrollWheelZoom: false, zoomSnap: 0.5 });
    L.tileLayer(PALE, { attribution: GSI_ATTR, maxZoom: 18, minZoom: 8 }).addTo(map);
    lines = segs.map((seg, i) => L.polyline(seg.line.map(([lon, lat]) => [lat, lon]), mapStyle(st[i].status))
      .on("click", () => select(i, true)).addTo(map));
    marks = L.layerGroup().addTo(map);
    if (lines.length) map.fitBounds(L.featureGroup(lines).getBounds(), { padding: [18, 18] });
  } else {
    mapEl.replaceChildren(h("p", { class: "fine" }, "地図を読み込めませんでした。表と路線の帯は使えます。"));
  }
  refresh();
  const onResize = () => drawBand();
  window.addEventListener("resize", onResize);
  return () => {
    window.removeEventListener("resize", onResize);
    if (map) map.remove();
  };
}
