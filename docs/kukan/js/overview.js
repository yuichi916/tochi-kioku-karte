// 地図の入口の画面の判断。DOM に触らない（テストから読む）。
// overview.json：全系統の区間を「どこから・どこまで・線」ごとに1本にまとめたもの。
import { isCheck } from "./calc.js";
import { normKana } from "./mae.js";

// 地図で重ねるときの強さ（大きいほど危ない。上に描く）
export const STATUS_RANK = { none: 0, ok: 1, tight: 2, nocand: 3, noarr: 3, late: 4 };

// その区間を通る系統の判定のうち、一番悪いもの。知らない系統・番号は飛ばす
export function segmentWorst(refs, statusesById) {
  let worst = "none";
  for (const [pid, i] of refs || []) {
    const st = statusesById[pid]?.[i];
    if (st && (STATUS_RANK[st] ?? 0) > STATUS_RANK[worst]) worst = st;
  }
  return worst;
}

// 系統 id → overview.segments の番号の並び（一覧に指をのせたとき、その系統を地図で浮き出させる）
export function patternSegments(overview) {
  const out = {};
  (overview?.segments || []).forEach((seg, k) => {
    for (const [pid] of seg.refs || []) {
      if (!out[pid]) out[pid] = [];
      if (out[pid][out[pid].length - 1] !== k) out[pid].push(k);
    }
  });
  return out;
}

// 系統板の四角に入れる番号。バスは headsign の「;」の前（例：N2）。路面電車は番号がないので「電」
export function routeCode(p) {
  if (p?.feed === "tram") return "電";
  const hs = String(p?.headsign || "");
  return hs.includes(";") ? hs.split(";")[0].trim() : "";
}

export function routeName(p, info) {
  if (p?.feed === "tram") {
    const line = String(info?.route_id || "").replace(/(上り|下り).*$/, "").trim();
    return line ? `路面電車 ${line}` : "路面電車";
  }
  return p?.route_name || "（名前なし）";
}

// 行き先の短い名前（経由を落とす）
export function destShort(p) {
  return String(p?.headsign || "").split(";").pop().replace(/（.*$/, "").trim();
}

// 同じに見える系統を、始発で見分ける
export function originLabel(info) {
  if (!info || !info.first) return "";
  return info.first === info.last ? "ひと回り" : `${info.first}から`;
}

// 一覧の割合の帯：浸水する区間の数（要確認は間に合わないと同じに数える）
export function shareCounts(statuses) {
  const out = { bad: 0, tight: 0, ok: 0 };
  for (const st of statuses || []) {
    if (st === "late" || isCheck(st)) out.bad += 1;
    else if (st === "tight") out.tight += 1;
    else if (st === "ok") out.ok += 1;
  }
  return out;
}

export function matchPattern(p, info, q) {
  const nq = normKana(q);
  if (!nq) return true;
  return [routeCode(p), routeName(p, info), p?.route_name, destShort(p), info?.first]
    .some((x) => x && normKana(x).includes(nq));
}

// 系統ごとの停留所の名前の並び（overview の refs の区間の番号で、道すじの順にならべる）
export function patternStopNames(overview) {
  const bySeg = {};
  for (const seg of overview?.segments || []) {
    for (const [pid, i] of seg.refs || []) {
      if (!bySeg[pid]) bySeg[pid] = [];
      bySeg[pid][i] = seg;
    }
  }
  const name = (sid) => overview.stops?.[sid]?.name || sid;
  const out = {};
  for (const [pid, segs] of Object.entries(bySeg)) {
    const list = segs.filter(Boolean);
    out[pid] = list.length ? [name(list[0].from), ...list.map((x) => name(x.to))] : [];
  }
  return out;
}

function serviceLabel(p) {
  const t = p?.trips_per_day;
  if (!t) return "";
  if (!t.weekday) return "平日の便なし";
  if (!t.saturday && !t.holiday) return "平日だけ";
  return "";
}

// 番号・名前・行き先・始発がみな同じに見える系統に、見分けの言葉を付ける。
// その系統にだけある停留所（道すじの早い方）と、走る日。どちらもなければ平日の便の数
export function lookAlikeLabels(patterns, infoById, stopNamesById) {
  const groups = new Map();
  for (const p of patterns || []) {
    const info = infoById?.[p.id];
    const key = [routeCode(p), routeName(p, info), destShort(p), originLabel(info)].join("|");
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(p);
  }
  const out = {};
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    for (const p of group) {
      const others = new Set(group.filter((x) => x !== p).flatMap((x) => stopNamesById?.[x.id] || []));
      const via = (stopNamesById?.[p.id] || []).find((n) => !others.has(n));
      const parts = [via ? `${via} 経由` : "", serviceLabel(p)].filter(Boolean);
      out[p.id] = parts.length ? parts.join("・") : `平日 ${p.trips_per_day?.weekday ?? 0} 便`;
    }
  }
  return out;
}

// その区間を通る系統のうち、list（浸水する系統など）に入っているものだけ。重ねずに、出てきた順
export function segmentRoutes(refs, ids) {
  const out = [];
  for (const [pid] of refs || []) if (ids.has(pid) && !out.includes(pid)) out.push(pid);
  return out;
}
