// ハッシュで画面を切りかえる。#/ 地図の画面、#/p/<id> 系統の画面。ほかの画面はここで登録する。
import { h } from "./dom.js";
import { renderPattern } from "./ledger.js";
import { renderHome } from "./home.js";
import { renderGyoro, renderShanai, renderStop } from "./print.js";
import { renderLive } from "./live.js";
import { renderMae } from "./mae.js";
import { renderAbout } from "./about.js";

const routes = [];
export function route(pattern, render) {
  routes.push([pattern, render]);
}

let renderSeq = 0;
let cleanup = null;

async function go({ keepScroll = false } = {}) {
  const path = decodeURIComponent(location.hash.replace(/^#/, "")) || "/";
  const view = document.getElementById("view");
  const mine = ++renderSeq;
  const y = window.scrollY;
  if (cleanup) {
    try { cleanup(); } catch (e) { console.error(e); }
    cleanup = null;
  }
  document.querySelectorAll(".nav a").forEach((a) => {
    const target = a.getAttribute("href").replace(/^#/, "");
    a.toggleAttribute("aria-current", target === "/" ? path === "/" || path.startsWith("/p/") || path.startsWith("/print/") || path.startsWith("/mae") : path.startsWith(target));
  });
  for (const [re, render] of routes) {
    const m = re.exec(path);
    if (!m) continue;
    try {
      const done = await render(m, view, () => mine === renderSeq);
      if (mine === renderSeq && typeof done === "function") cleanup = done;
      else if (typeof done === "function") done();
    } catch (e) {
      console.error(e);
      if (mine === renderSeq) view.replaceChildren(h("section", { class: "sheet" }, h("p", {}, "読み込めませんでした。"), h("p", { class: "fine" }, String(e.message || e))));
    }
    if (mine === renderSeq) window.scrollTo(0, keepScroll ? y : 0);
    return;
  }
  view.replaceChildren(h("section", { class: "sheet" }, h("p", {}, "この画面はありません。"), h("p", {}, h("a", { href: "#/" }, "地図へもどる"))));
}

route(/^\/$/, (m, view, isCurrent) => renderHome(view, isCurrent));
route(/^\/p\/([\w-]+)$/, (m, view, isCurrent) => renderPattern(view, m[1], isCurrent));
route(/^\/print\/gyoro\/([\w-]+)$/, (m, view, isCurrent) => renderGyoro(view, m[1], isCurrent));
route(/^\/print\/shanai\/([\w-]+)$/, (m, view, isCurrent) => renderShanai(view, m[1], isCurrent));
route(/^\/print\/stop\/(.+)$/, (m, view, isCurrent) => renderStop(view, m[1], isCurrent));
route(/^\/live$/, (m, view, isCurrent) => renderLive(view, isCurrent));
route(/^\/mae(?:\/(.+))?$/, (m, view, isCurrent) => renderMae(view, isCurrent, m[1]));
route(/^\/about$/, (m, view, isCurrent) => renderAbout(view, isCurrent));

window.addEventListener("hashchange", () => go());
window.addEventListener("kukan:settings", () => go({ keepScroll: true }));
// 画面ごとのモジュールが route() を呼び終えてから最初の表示をする
queueMicrotask(() => go());
