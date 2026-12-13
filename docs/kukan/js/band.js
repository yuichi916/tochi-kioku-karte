// 路線の帯：車内の扉の上にある路線図のように、停留所を1列に並べ、区間の状態を「線の種類」で描く。
// 色だけに頼らない（太さと破線でも分かる）。
import { s } from "./dom.js";
import { STATUS_LABEL, isCheck } from "./calc.js";

const C = { green: "#00843d", shu: "#c23b2c", ink: "#23241f" };

export function bandStyle(status) {
  switch (status) {
    case "ok": return { stroke: C.green, width: 3, dash: null };
    case "tight": return { stroke: C.shu, width: 3, dash: "7 4" };
    case "late": return { stroke: C.shu, width: 6, dash: null };
    case "nocand":
    case "noarr": return { stroke: C.shu, width: 6, dash: "1 7" };
    default: return { stroke: C.ink, width: 1, dash: "2 3" };
  }
}

// 判定の欄や凡例に置く、短い線の見本
export function lineSample(status, w = 34) {
  const st = bandStyle(status);
  return s("svg", { class: "sample", width: w, height: 10, viewBox: `0 0 ${w} 10`, "aria-hidden": "true" },
    s("line", { x1: 2, y1: 5, x2: w - 2, y2: 5, stroke: st.stroke, "stroke-width": st.width,
      "stroke-dasharray": st.dash, "stroke-linecap": isCheck(status) ? "round" : "butt" }));
}

// slim：系統の画面の、地図の横に置く細い帯。停留所の名前の字はなし（両端の名前は画面の側で添える）
function renderSlim(pattern, statuses, opts) {
  const n = statuses.length;
  const pad = 8;
  const width = Math.max(60, opts.width || 600);
  const step = Math.max(4, (width - pad * 2) / Math.max(1, n));
  const w = Math.round(pad * 2 + step * n);
  const y = 10;
  const hgt = 20;
  const stops = pattern.stops || [];
  const svg = s("svg", { class: "band slim", width: w, height: hgt, viewBox: `0 0 ${w} ${hgt}`, role: "img",
    "aria-label": `${pattern.route_name || ""} の路線の帯（左が始発）` });
  const x = (k) => pad + step * k;
  if (Number.isInteger(opts.selected) && opts.selected >= 0 && opts.selected < n) {
    svg.append(s("rect", { class: "band-sel", x: x(opts.selected), y: 0, width: step, height: hgt, fill: "#d6dfeb" }));
  }
  for (let i = 0; i < n; i++) {
    const st = bandStyle(statuses[i]);
    const g = s("g", { class: "band-seg", "data-seg": i, tabindex: 0 });
    const from = stops[i] ? stops[i].name : "";
    const to = stops[i + 1] ? stops[i + 1].name : "";
    g.append(s("title", {}, `${i + 1}. ${from} → ${to}：${STATUS_LABEL[statuses[i]] || ""}`));
    g.append(s("rect", { x: x(i), y: 0, width: step, height: hgt, fill: "transparent" }));
    g.append(s("line", { x1: x(i), y1: y, x2: x(i + 1), y2: y, stroke: st.stroke, "stroke-width": st.width,
      "stroke-dasharray": st.dash, "stroke-linecap": isCheck(statuses[i]) ? "round" : "butt" }));
    svg.append(g);
  }
  for (const k of [0, n]) {
    svg.append(s("circle", { cx: x(k), cy: y, r: 4.5, fill: "#ffffff", stroke: "#23241f", "stroke-width": 2 }));
  }
  return svg;
}

export function renderBand(pattern, statuses, opts = {}) {
  if (opts.slim && !opts.compact) return renderSlim(pattern, statuses, opts);
  const n = statuses.length;
  const compact = !!opts.compact;
  const pad = compact ? 2 : 14;
  const width = Math.max(60, opts.width || 600);
  const step = Math.max(compact ? 2 : 26, (width - pad * 2) / Math.max(1, n));
  const w = Math.round(pad * 2 + step * n);
  const y = compact ? 7 : 16;
  const stops = pattern.stops || [];
  const names = !compact && stops.length === n + 1;
  const longest = names ? Math.max(...stops.map((x) => [...x.name].length)) : 0;
  const hgt = compact ? 14 : y + 14 + Math.min(longest, 12) * 12.5 + 6;
  const svg = s("svg", { class: compact ? "band compact" : "band", width: w, height: Math.round(hgt),
    viewBox: `0 0 ${w} ${Math.round(hgt)}`, role: "img",
    "aria-label": compact ? "路線の帯（区間ごとの判定）" : `${pattern.route_name || ""} の路線の帯` });
  const x = (k) => pad + step * k;

  if (!compact && Number.isInteger(opts.selected) && opts.selected >= 0 && opts.selected < n) {
    svg.append(s("rect", { class: "band-sel", x: x(opts.selected), y: 0, width: step, height: hgt, fill: "#f1e9d6" }));
  }
  for (let i = 0; i < n; i++) {
    const st = bandStyle(statuses[i]);
    const g = s("g", { class: "band-seg", "data-seg": i, tabindex: compact ? null : 0 });
    if (!compact) {
      const from = stops[i] ? stops[i].name : "";
      const to = stops[i + 1] ? stops[i + 1].name : "";
      g.append(s("title", {}, `${i + 1}. ${from} → ${to}：${STATUS_LABEL[statuses[i]] || ""}`));
      g.append(s("rect", { x: x(i), y: y - 9, width: step, height: 18, fill: "transparent" }));
    }
    g.append(s("line", { x1: x(i), y1: y, x2: x(i + 1), y2: y, stroke: st.stroke, "stroke-width": compact ? Math.max(1.5, st.width * 0.6) : st.width,
      "stroke-dasharray": compact && st.dash ? st.dash.split(" ").map((v) => Math.max(1, v * 0.6)).join(" ") : st.dash,
      "stroke-linecap": isCheck(statuses[i]) ? "round" : "butt" }));
    svg.append(g);
  }
  if (!compact) {
    for (let k = 0; k <= n; k++) {
      const end = k === 0 || k === n;
      svg.append(s("circle", { cx: x(k), cy: y, r: end ? 5 : 3.4, fill: "#fcfaf5", stroke: "#23241f", "stroke-width": end ? 2 : 1.4 }));
      if (names) {
        const name = [...stops[k].name].slice(0, 12).join("") + ([...stops[k].name].length > 12 ? "…" : "");
        svg.append(s("text", { x: x(k), y: y + 12, class: "band-name", "font-size": 11.5 }, name));
      }
    }
  }
  return svg;
}
