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
