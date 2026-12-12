// 余裕と判定の計算。区間の JSON（arrival_min・cands）と設定から、その区間の状態を出す。

export const SPEEDS = { normal: 1.0, slow: 0.5 }; // m/s
export const DEFAULTS = { prepMin: 5, okMin: 5, tightMin: 0, judgeSpeed: "normal" };
export const STATUS_LABEL = {
  none: "浸水の想定なし",
  nocand: "逃げる先が見つからない（要確認）",
  ok: "余裕あり",
  tight: "ぎりぎり",
  late: "間に合わない",
};

export function walkMin(distM, speedMps) {
  return distM / speedMps / 60;
}

export function marginMin(arrivalMin, prepMin, walk) {
  return arrivalMin - (prepMin + walk);
}

export function classify(margin, settings) {
  if (margin >= settings.okMin) return "ok";
  if (margin >= settings.tightMin) return "tight";
  return "late";
}

export function segmentStatus(seg, choiceIdx, settings) {
  const empty = { cand: null, walkNormal: null, walkSlow: null, margin: null };
  if (seg.arrival_min === null || seg.arrival_min === undefined) return { status: "none", ...empty };
  const cands = seg.cands || [];
  if (cands.length === 0) return { status: "nocand", ...empty };
  const idx = Number.isInteger(choiceIdx) && choiceIdx >= 0 && choiceIdx < cands.length ? choiceIdx : 0;
  const cand = cands[idx];
  const walkNormal = walkMin(cand.dist_m, SPEEDS.normal);
  const walkSlow = walkMin(cand.dist_m, SPEEDS.slow);
  const walk = settings.judgeSpeed === "slow" ? walkSlow : walkNormal;
  const margin = marginMin(seg.arrival_min, settings.prepMin, walk);
  return { status: classify(margin, settings), cand, walkNormal, walkSlow, margin };
}
