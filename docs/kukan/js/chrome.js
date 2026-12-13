// 画面の共通の部品：目的の1行、使い方の3つの手順、系統板、題、開閉、判定の前提。
// モジュールの一番上では DOM に触らない（node のテストが、これを読むモジュールを読むため）。
import { h } from "./dom.js";
import { setSettings, SETTING_CHOICES } from "./settings.js";
import { STATUS_LABEL } from "./calc.js";
import { lineSample } from "./band.js";

export const PURPOSE = "揺れたとき、バスの乗客とどこへ歩くか。路線ごとに決めて、紙にして配るための台帳です。";

export function purposeLine() {
  return h("p", { class: "purpose" }, PURPOSE);
}

const STEP_NAMES = [
  ["① 系統を選ぶ", "① 選ぶ"],
  ["② 逃げる先を確かめる", "② 確かめる"],
  ["③ 紙にして配る", "③ 紙にする"],
];

// 3つの停留所を線でつないだ小さな路線図。いまの手順の停留所を塗る
export function stepsGuide(current, { patternId, onPrint } = {}) {
  const msg = h("p", { class: "steps-msg", role: "status" });
  const need = (e) => {
    e.preventDefault();
    msg.textContent = "先に、地図か一覧で系統を選んでください。";
  };
  const items = STEP_NAMES.map(([long, short], k) => {
    const n = k + 1;
    let attrs;
    if (n === 1) attrs = { href: "#/" };
    else if (n === 2) attrs = patternId ? { href: `#/p/${patternId}` } : { href: "#/", onclick: need };
    else attrs = { href: patternId ? `#/p/${patternId}` : "#/", onclick: (e) => {
      if (patternId && onPrint) { e.preventDefault(); onPrint(); } else need(e);
    } };
    return h("li", { class: n === current ? "on" : n < current ? "done" : null, "aria-current": n === current ? "step" : null },
      h("a", attrs, h("span", { class: "st-dot", "aria-hidden": "true" }),
        h("span", { class: "st-long" }, long), h("span", { class: "st-short", "aria-hidden": "true" }, short)));
  });
  return h("nav", { class: "steps-guide", "aria-label": "使い方の手順" }, h("ol", {}, items), msg);
}

// 系統板：車の前の行き先の表示のように、墨の帯に白い字で組む
export function routeBoard({ code, name, dest, origin }) {
  return h("h1", { class: "route-board" },
    code ? h("span", { class: "rb-code" }, code) : null,
    h("span", { class: "rb-main" },
      dest ? [h("span", { class: "rb-name" }, name), h("span", { class: "rb-dest" }, `${dest} 行き`)] : h("span", { class: "rb-dest" }, name)),
    origin ? h("span", { class: "rb-origin" }, origin) : null);
}

export function pageHead(title, lead) {
  return h("header", { class: "page-head" }, h("h1", {}, title), lead ? h("p", { class: "lead" }, lead) : null);
}

// 開閉。key があれば、画面を作り直しても開いた・閉じたを覚えておく
const openState = new Map();
export function disclosure(label, body, { key, open = false } = {}) {
  const isOpen = key && openState.has(key) ? openState.get(key) : open;
  const d = h("details", { class: "disc", open: isOpen }, h("summary", {}, label), h("div", { class: "disc-body" }, body));
  if (key) d.addEventListener("toggle", () => openState.set(key, d.open));
  return d;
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
    sel("prepMin", "揺れてから歩き出すまで", "分", "揺れが収まるのを待ち、扉を開けて声をかける時間"),
    speed,
    sel("okMin", "「余裕あり」とする残り", "分以上", null));
}

export function premiseDisclosure(settings) {
  return disclosure("前提を変える", premiseForm(settings), { key: "premise" });
}

export function legend() {
  return h("p", { class: "legend" },
    ["late", "nocand", "tight", "ok", "none"].map((st) => h("span", { class: "lg" }, lineSample(st), STATUS_LABEL[st])));
}
