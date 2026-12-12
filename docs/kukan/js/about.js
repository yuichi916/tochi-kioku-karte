// このサイトについて（#/about）。計算のしかた、弱いところ、データと出典、問い合わせ先。
import { h } from "./dom.js";
import { loadMeta } from "./data.js";
import { CONTACT_URL } from "./print.js";

const CC_BY = "https://creativecommons.org/licenses/by/4.0/deed.ja";

// 画面だけで読むもの（build では使っていないので meta.json にない）
const RUNTIME_SOURCES = [
  { name: "とさでん交通 路線バス GTFS-RT 車両位置", publisher: "とさでん交通株式会社（公共交通オープンデータセンター）", version: "その時点の位置", license: "CC BY 4.0",
    url: "https://api-public.odpt.org/api/v4/gtfs/realtime/odpt_TosadenTraffic_Regularbus_vehicle" },
  { name: "国土地理院 自然災害伝承碑", publisher: "国土地理院", version: "画面を開いた時点", license: "国土地理院コンテンツ利用規約",
    url: "https://www.gsi.go.jp/bousaichiri/denshouhi.html" },
  { name: "地理院タイル（淡色地図）", publisher: "国土地理院", version: "画面を開いた時点", license: "国土地理院コンテンツ利用規約",
    url: "https://maps.gsi.go.jp/development/ichiran.html" },
];

const sec = (no, title, ...body) => h("section", { class: "about-sec" }, h("h3", {}, h("span", { class: "kan" }, no), title), ...body);

export async function renderAbout(view, isCurrent) {
  const meta = await loadMeta();
  if (!isCurrent()) return null;
  const all = [...meta.sources, ...RUNTIME_SOURCES];
  const gtfsCredit = (what) => h("li", {}, `この作品は、以下の著作物を改変して利用しています。とさでん交通株式会社、${what}、クリエイティブ・コモンズ・ライセンス 表示4.0国際（`,
    h("a", { href: CC_BY, target: "_blank", rel: "noopener" }, CC_BY), "）");

  view.replaceChildren(h("section", { class: "sheet about" },
    h("header", { class: "sheet-head" },
      h("p", { class: "form-no" }, "様式 区-5", h("span", {}, "このサイトについて")),
      h("h2", {}, "この台帳の作り方と、弱いところ"),
      h("p", { class: "lead" }, "バス会社と運転士の方が、揺れたときに乗客と一緒にどこへ歩くかを、ふだんから決めておくための台帳です。路線ごとの紙（行路表の添え紙・車内の掲示・停留所の掲示）にして使うことを考えています。")),

    sec("一", "この台帳でしていること",
      h("ol", { class: "steps" },
        h("li", {}, "とさでん交通の路線バス・路面電車の時刻表（GTFS）から、系統ごとの道すじと停留所の並びを取り出し、停留所と停留所のあいだを1つの「区間」にしました。"),
        h("li", {}, "区間の線を 25m ごとの点に分け、国土数値情報の津波浸水想定（A40）で浸水の深さを、行政区域（N03）で市町村を調べます。"),
        h("li", {}, "浸水する点から、国土地理院の道路中心線にそって、近い逃げる先を3つまで探します。逃げる先は、指定緊急避難場所（津波）と、浸水想定区域の外（浸水の面から 20m 以上離れた道）です。ただし、橋や高架の上だけの点と、まわりを浸水に囲まれた細い所（川筋など。半径 300m に引いた16本の線のうち14本以上が浸水に当たる所）は、外にしません。道のりで 3km より遠いものは探しません。停留所の掲示は、停留所そのものの位置から探します。"),
        h("li", {}, "区間の中で、津波が来るまでの分から歩く時間を引いた残りが一番少ない点を選び、その区間を代表させます。"),
        h("li", {}, "余裕＝津波が来るまでの分−（揺れてから歩き出すまで＋歩く時間）。歩く速さは、ふつう 1.0m/秒、ゆっくり（高齢の人・車いす）0.5m/秒です。残りが「余裕あり」の区切り以上なら「余裕あり」、0分以上なら「ぎりぎり」、それより少なければ「間に合わない」とします。"))),

    sec("二", "弱いところ",
      h("ul", { class: "weak" },
        h("li", {}, h("b", {}, "津波が来るまでの分は、市町村ごとの最短です。"), `内閣府の市町村別一覧表にある、海岸で津波が +1m になるまでの一番早い時間を、その市町村の区間すべてに当てています（高知市は ${meta.arrival.values["高知市"]} 分、南国市は ${meta.arrival.values["南国市"]} 分）。市内で一番早く津波が来る海岸の時間で見ているので、海から離れた区間では、実際よりかなり厳しく出ます。`),
        h("li", {}, "高知県の資料では、避難に使える時間を「津波が来る時間−揺れが続く時間」と考えます。この台帳の「揺れてから歩き出すまで」は、揺れが続く時間と、扉を開けて声をかける時間を合わせたものとして決めてください。"),
        h("li", {}, "初期の設定（揺れてから歩き出すまで 5分、「余裕あり」は残り 5分以上）では、高知市の浸水する区間に「余裕あり」は出ません。10分−5分で、歩く前から残りが 5分しかないためです。"),
        h("li", {}, "浸水の深さは 2016年度版のデータ（高知県の平成24年の想定）で、国の到達時間の表（令和7年）とは年版がずれています。"),
        h("li", {}, "歩く時間は道のり÷速さです。坂・階段・橋の通行止め・人の混み合い・がれきは入っていません。"),
        h("li", {}, "道のりは、国土地理院の道路中心線のつながりだけで測っています。並んだ道のあいだの植え込みや、駅前の広場のように線がつながっていない所は、遠回りで測るので長めに出ることがあります（浸水する区間の約 4% で、直線の3倍以上になっています）。短い近道を知っている場合は、台帳で逃げる先を選び直し、注記に書いてください。"),
        h("li", {}, "避難場所は、国土地理院が市町村の指定をまとめたものです。最新の指定は市町村に確かめてください。現場で使えない逃げる先は、台帳で選び直し、注記に理由を書いてください。"))),

    sec("三", "これは何でないか",
      h("p", { class: "plain" }, "気象庁の警報・予報ではありません。想定にもとづく準備のための目安です。実際の地震では、揺れが収まりしだい、より高い所へ逃げてください。")),

    sec("四", "データと出典",
      h("ul", { class: "credits" }, gtfsCredit("路線バス（GTFS）"), gtfsCredit("路面電車（GTFS）"), gtfsCredit("路線バス 車両位置（GTFS-RT）")),
      h("div", { class: "scroll" }, h("table", { class: "ruled src" },
        h("thead", {}, h("tr", {}, h("th", {}, "データ"), h("th", {}, "提供"), h("th", {}, "年版・取得"), h("th", {}, "利用の条件"))),
        h("tbody", {}, all.map((x) => h("tr", {},
          h("td", {}, h("a", { href: x.url, target: "_blank", rel: "noopener" }, x.name)),
          h("td", {}, x.publisher), h("td", {}, x.version), h("td", {}, x.license)))))),
      h("p", { class: "fine" }, `計算した日：${meta.built_at}。`, ...(meta.notes || []))),

    sec("五", "問い合わせ",
      h("p", { class: "plain" }, "まちがい、使えない逃げる先、使ってみた感想は、こちらへお知らせください。",
        h("a", { href: CONTACT_URL, target: "_blank", rel: "noopener" }, CONTACT_URL)))));
  return null;
}
