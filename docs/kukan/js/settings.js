// 判定の前提（準備の時間・判定に使う速さ・区切り）。端末の中だけに保存する。
import { DEFAULTS } from "./calc.js";

const KEY = "kukan.settings.v1";
const ALLOWED = {
  prepMin: [3, 5, 7, 10],
  okMin: [3, 5, 10],
  tightMin: [0],
  judgeSpeed: ["normal", "slow"],
};

function clean(obj) {
  const out = { ...DEFAULTS };
  for (const [k, allowed] of Object.entries(ALLOWED)) {
    if (obj && allowed.includes(obj[k])) out[k] = obj[k];
  }
  return out;
}

export function getSettings() {
  try {
    return clean(JSON.parse(localStorage.getItem(KEY) || "null"));
  } catch {
    return { ...DEFAULTS };
  }
}

export function setSettings(partial) {
  const next = clean({ ...getSettings(), ...partial });
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* 保存できない端末でも、その場の画面には効かせる */
  }
  window.dispatchEvent(new CustomEvent("kukan:settings", { detail: next }));
  return next;
}

export const SETTING_CHOICES = ALLOWED;
