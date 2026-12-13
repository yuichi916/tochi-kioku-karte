// いま走っているバス（#/live）。営業所の運行管理で、いま揺れたらどの車両が厳しい区間にいるかを見る画面。
// とさでん交通の車両位置（GTFS-RT、CC BY 4.0、トークン不要）を 30 秒ごとに読む。タブが隠れている間は止める。
import { segmentStatus, STATUS_LABEL, isCheck } from "./calc.js";
import { segKey, resolveEdit } from "./edits.js";
import { decodeVehiclePositions, RT_URL } from "./rt.js";
import { nearestSegment } from "./geo.js";
import { h } from "./dom.js";
import { loadTrips, loadPattern, getEdits } from "./data.js";
import { getSettings } from "./settings.js";
import { pageHead, disclosure } from "./chrome.js";

const POLL_MS = 30000;
const MATCH_M = 150;
const fmt = new Intl.DateTimeFormat("ja-JP", { timeZone: "Asia/Tokyo", hour: "2-digit", minute: "2-digit", hour12: false });

export function hhmm(d) {
  return fmt.format(d);
}

export function liveSummary(vehicles, fetchState) {
  const t = hhmm(fetchState.at);
  if (!fetchState.ok) return `取得できませんでした（${t}）。前の位置を薄く出しています`;
  if (vehicles.length === 0) return `いま走っている車両はありません（${t} 時点）`;
  const count = (pred) => vehicles.filter(pred).length;
  const late = count((v) => v.status === "late" || isCheck(v.status));
  const tight = count((v) => v.status === "tight");
  const unknown = count((v) => v.status === "unknown");
  return `${t} 時点で ${vehicles.length} 台が走っています。いま揺れたら、間に合わない区間に ${late} 台、ぎりぎりの区間に ${tight} 台`
    + (unknown ? `。区間が分からない車両 ${unknown} 台` : "");
}

const MARK = {
  late: ["▲", "間に合わない"],
  nocand: ["▲", "逃げる先が見つからない"],
  noarr: ["▲", "津波までの分が分からない"],
  tight: ["◆", "ぎりぎり"],
  ok: ["●", "余裕あり"],
  none: ["○", "浸水の想定なし"],
  unknown: ["？", "区間が分からない"],
};
const ORDER = ["late", "nocand", "noarr", "tight", "unknown", "ok", "none"];

async function placeVehicles(raw, trips, settings, store) {
  const out = [];
  for (const v of raw) {
    const pid = trips[v.tripId];
    let pat = null;
    let seg = null;
    if (pid) {
      try {
        pat = await loadPattern(pid);
        seg = nearestSegment(pat.segments, v.lon, v.lat, MATCH_M);
      } catch {
        pat = null;
      }
    }
    const status = seg === null || !pat ? "unknown"
      : segmentStatus(pat.segments[seg], resolveEdit(store.get(segKey(pat.id, seg)), pat.segments[seg]).idx, settings).status;
    out.push({ ...v, pat, seg, status });
  }
  out.sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status));
  return out;
}

export async function renderLive(view, isCurrent) {
  const trips = await loadTrips();
  if (!isCurrent()) return null;
  const settings = getSettings();
  const store = getEdits();
  const summary = h("p", { class: "tally live-sum", role: "status" }, "車両の位置を読んでいます…");
  const mapEl = h("div", { class: "map live-map" });
  const tbody = h("tbody");
  view.replaceChildren(h("section", { class: "live-page" },
    pageHead("いま走っているバス", "いま揺れたら、どの車両が厳しい区間にいるか。路線バスの位置を 30 秒ごとに読みなおします。"),
    summary,
    h("div", { class: "map-row" }, mapEl),
    h("p", { class: "legend" }, ORDER.map((k) => h("span", { class: "lg" }, h("b", { class: `vm vm-${k}` }, MARK[k][0]), MARK[k][1]))),
    h("div", { class: "scroll" }, h("table", { class: "ruled live" },
      h("thead", {}, h("tr", {}, h("th", {}, "判定"), h("th", {}, "系統・行き先"), h("th", {}, "いる区間"), h("th", {}, "逃げる先"), h("th", { class: "num" }, "位置の時刻"))),
      tbody)),
    disclosure("この画面について", [
      h("p", { class: "plain" }, "営業所の運行管理で、いま揺れたらどの車両が厳しい区間にいるかを見るための画面です。路面電車は位置の公開がないため出ません。判定は台帳と同じ前提と直しで出しています。逃げる先の方角と道のりは、区間の中で一番間に合いにくい所から測っています。"),
      h("p", { class: "fine" }, "データ：とさでん交通 路線バス GTFS-RT 車両位置（公共交通オープンデータセンター、CC BY 4.0）を加工。位置は数十秒遅れることがあります。")], { key: "live-about" })));

  const L = window.L;
  let map = null;
  let layer = null;
  if (L) {
    map = L.map(mapEl, { scrollWheelZoom: false, zoomSnap: 0.5 }).setView([33.559, 133.531], 13);
    L.tileLayer("https://cyberjapandata.gsi.go.jp/xyz/pale/{z}/{x}/{y}.png", {
      attribution: '<a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank" rel="noopener">地理院タイル</a>', maxZoom: 18,
    }).addTo(map);
    layer = L.layerGroup().addTo(map);
  }

  let last = [];
  let lastAt = 0;
  let timer = null;
  let busy = false;
  let alive = true;
  let fitted = false;

  function draw(vehicles, stale) {
    if (layer) {
      layer.clearLayers();
      for (const v of vehicles) {
        const [glyph, label] = MARK[v.status];
        L.marker([v.lat, v.lon], {
          icon: L.divIcon({ className: `vmark vm-${v.status}${stale ? " stale" : ""}`, html: `<b>${glyph}</b><span>${label}</span>`, iconSize: null }),
          keyboard: false,
        }).bindTooltip(h("span", {}, v.pat ? `${v.pat.route_name}（${String(v.pat.headsign || "").replace(/;/g, " ")}）` : "系統が分からない車両")).addTo(layer);
      }
    }
    tbody.replaceChildren(...vehicles.map((v) => {
      const seg = v.pat && v.seg !== null ? v.pat.segments[v.seg] : null;
      const name = (sid) => (v.pat.stops.find((x) => x.id === sid) || {}).name || sid;
      const st = seg ? segmentStatus(seg, resolveEdit(store.get(segKey(v.pat.id, v.seg)), seg).idx, settings) : null;
      return h("tr", { class: `st-${v.status}${stale ? " stale" : ""}` },
        h("td", { class: "c-judge" }, h("b", { class: `vm vm-${v.status}` }, MARK[v.status][0]), MARK[v.status][1]),
        h("td", { class: "c-route" }, v.pat ? h("a", { href: `#/p/${v.pat.id}` }, v.pat.route_name) : "—",
          v.pat ? h("span", { class: "hs" }, String(v.pat.headsign || "").replace(/;/g, "　")) : null),
        h("td", {}, seg ? `${v.seg + 1}. ${name(seg.from)} → ${name(seg.to)}` : "—"),
        h("td", {}, st && st.cand ? `${st.cand.name}（${st.cand.bearing}・${st.cand.dist_m}m）` : seg && seg.depth === null ? "浸水の想定なし" : "—"),
        h("td", { class: "num" }, v.timestamp ? hhmm(new Date(v.timestamp * 1000)) : "—"));
    }));
  }

  async function tick() {
    if (busy || !alive || document.visibilityState === "hidden") return;
    busy = true;
    const at = new Date();
    try {
      const ctl = new AbortController();
      const to = setTimeout(() => ctl.abort(), 10000);
      const res = await fetch(RT_URL, { cache: "no-store", signal: ctl.signal });
      clearTimeout(to);
      if (!res.ok) throw new Error(String(res.status));
      const raw = decodeVehiclePositions(new Uint8Array(await res.arrayBuffer()));
      const vehicles = await placeVehicles(raw, trips, settings, store);
      if (!alive) return;
      last = vehicles;
      lastAt = Date.now();
      summary.textContent = liveSummary(vehicles, { ok: true, at });
      draw(vehicles, false);
      if (!fitted && map && vehicles.length) {
        map.fitBounds(vehicles.map((v) => [v.lat, v.lon]), { padding: [40, 40], maxZoom: 15 });
        fitted = true;
      }
    } catch (e) {
      if (!alive) return;
      lastAt = Date.now();
      summary.textContent = liveSummary(last, { ok: false, at });
      draw(last, true);
    } finally {
      busy = false;
    }
  }

  function start() {
    if (timer) return;
    timer = setInterval(tick, POLL_MS);
  }
  function stop() {
    clearInterval(timer);
    timer = null;
  }
  function onVisibility() {
    if (document.visibilityState === "hidden") stop();
    else {
      if (Date.now() - lastAt >= POLL_MS) tick();
      start();
    }
  }
  document.addEventListener("visibilitychange", onVisibility);
  tick();
  start();
  return () => {
    alive = false;
    stop();
    document.removeEventListener("visibilitychange", onVisibility);
    if (map) map.remove();
  };
}
