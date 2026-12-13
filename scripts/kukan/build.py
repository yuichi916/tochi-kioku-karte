"""区間の結果を、ブラウザが読む静的 JSON に書き出す。

使い方: python -I scripts/kukan/build.py --raw data_raw/kukan --out docs/kukan/data
"""

from __future__ import annotations

import argparse
import json
import shutil
import sys
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

import networkx as nx
import numpy as np
import shapely

# python -I はスクリプトの置き場所を探さないので、自分の置き場所だけを足す
sys.path.insert(0, str(Path(__file__).resolve().parent))

import gtfs  # noqa: E402
import hazard  # noqa: E402
import network  # noqa: E402
import overview  # noqa: E402
import segments  # noqa: E402
from arrival import ARRIVAL_MIN, ARRIVAL_SOURCE, ARRIVAL_URL  # noqa: E402
from fetch_raw import GTFS_FEEDS, KSJ_FILES  # noqa: E402
from links import LINKS_NOTE  # noqa: E402

JST = timezone(timedelta(hours=9))
MIN_COMPONENT = 500  # これより小さい道のかたまり（切れはし）には点を寄せない
SHELTER_SNAP_MAX_M = 300.0  # 道から 300m より遠い避難場所は候補にしない
OUTSIDE_MARGIN_M = 20.0  # 浸水の面から 20m 以上離れた節点を「浸水想定区域の外」とする
GSI_TERMS = "国土地理院コンテンツ利用規約"


def _first_shp(d: Path) -> str:
    found = sorted(d.glob("*.shp"))
    if not found:
        raise FileNotFoundError(f"shapefile がありません: {d}")
    return str(found[0])


def _fetched_on(files: list[str]) -> str | None:
    if not files:
        return None
    t = max(Path(f).stat().st_mtime for f in files)
    return datetime.fromtimestamp(t, JST).strftime("%Y-%m-%d")


def _dump(path: Path, obj) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def _road_parts(raw: Path, inu: hazard.Inundation, log):
    road_files = sorted(str(p) for p in (raw / "tiles" / "experimental_rdcl" / "16").glob("*/*.geojson"))
    g = network.build_graph(road_files)
    comps = sorted(nx.connected_components(g), key=len, reverse=True)
    keep = set()
    for i, comp in enumerate(comps):
        if i == 0 or len(comp) >= MIN_COMPONENT:  # 一番大きいかたまりは小さくても残す
            keep |= comp
    g = g.subgraph(keep).copy()
    snapper = network.Snapper(g) if g.number_of_nodes() else None

    nodes = list(g.nodes)
    outside: set = set()
    if nodes:
        arr = np.array(nodes, dtype=float)
        pts = shapely.points(arr[:, 0], arr[:, 1])
        near = np.zeros(len(nodes), dtype=bool)
        pi, _ = inu.tree.query(pts, predicate="dwithin", distance=OUTSIDE_MARGIN_M)
        near[pi] = True
        outside = {n for n, w in zip(nodes, near) if not w}

    shelter_files = sorted(str(p) for p in (raw / "tiles" / "skhb05" / "10").glob("*/*.geojson"))
    shelters = network.load_shelters(shelter_files)
    shelter_at: dict = {}
    far = 0
    for s in shelters:
        if snapper is None:
            break
        node, d = snapper.nearest(s.x, s.y)
        if d > SHELTER_SNAP_MAX_M:
            far += 1
            continue
        s.snap_m = d
        shelter_at.setdefault(node, []).append(s)
    log(f"道: 節点 {g.number_of_nodes()}、浸水域の外の節点 {len(outside)}。避難場所 {len(shelters)}（道から遠く外したもの {far}）")
    return g, snapper, shelter_at, outside, road_files, shelter_files


def _sources(feeds: list[gtfs.Feed], road_files: list[str], shelter_files: list[str]) -> list[dict]:
    names = {"bus": "路線バス", "tram": "路面電車"}
    out = [{
        "name": f"とさでん交通 {names[f.key]} GTFS", "publisher": "とさでん交通株式会社（GTFSデータリポジトリ）",
        "version": f"有効期間 {f.valid_from}〜{f.valid_to}", "license": "CC BY 4.0", "url": GTFS_FEEDS[f.key], "modified": True,
    } for f in feeds]
    out += [
        {"name": "国土数値情報 津波浸水想定データ（A40）高知県", "publisher": "国土交通省",
         "version": "2016年度版（高知県の平成24年の想定）", "license": "国土数値情報 利用約款（出典を書けば商用・再配布可）",
         "url": KSJ_FILES["A40"][0], "modified": True},
        {"name": "国土数値情報 行政区域データ（N03）高知県", "publisher": "国土交通省", "version": "2025年1月1日時点",
         "license": "国土数値情報 利用約款（出典を書けば商用・再配布可）", "url": KSJ_FILES["N03"][0], "modified": True},
        {"name": ARRIVAL_SOURCE, "publisher": "内閣府（防災担当）", "version": "令和7年3月",
         "license": "出典を書いて数字を引用", "url": ARRIVAL_URL, "modified": False},
        {"name": "国土地理院 道路中心線（ベクトルタイル experimental_rdcl）", "publisher": "国土地理院",
         "version": f"取得 {_fetched_on(road_files)}", "license": GSI_TERMS,
         "url": "https://maps.gsi.go.jp/development/ichiran.html", "modified": True},
        {"name": "国土地理院 指定緊急避難場所データ（津波）", "publisher": "国土地理院（市町村の指定をまとめたもの）",
         "version": f"取得 {_fetched_on(shelter_files)}", "license": GSI_TERMS,
         "url": "https://www.gsi.go.jp/bousaichiri/hinanbasho.html", "modified": True},
    ]
    return out


def make_is_outside(g: nx.Graph, outside: set, inu) -> "Callable":
    """逃げる先にしてよい「浸水想定区域の外」の点か。浸水の面から離れていても、橋・高架の上だけの点と、
    まわりを浸水に囲まれた点（川筋・浸水の中の小さな島）は除く（安全側）。結果は点ごとに覚えておく。"""
    memo: dict = {}

    def ok(n) -> bool:
        if n not in outside:
            return False
        if n not in memo:
            memo[n] = not network.on_structure_only(g, n) and not inu.surrounded(n[0], n[1])
        return memo[n]

    return ok


def build(raw: Path, out: Path, log=print) -> dict:
    raw, out = Path(raw), Path(out)
    t0 = time.time()
    feeds = [gtfs.load_feed(str(zp), key) for key in ("bus", "tram") if (zp := raw / "gtfs" / f"{key}.zip").exists()]
    if not feeds:
        raise FileNotFoundError(f"GTFS がありません: {raw / 'gtfs'}")
    inu = hazard.Inundation(_first_shp(raw / "ksj" / "A40"))
    munis = hazard.Municipalities(_first_shp(raw / "ksj" / "N03"))
    g, snapper, shelter_at, outside, road_files, shelter_files = _road_parts(raw, inu, log)

    if snapper is None:
        def find_cands(x, y):
            return []
    else:
        find_cands = segments.make_finder(g, snapper, shelter_at, make_is_outside(g, outside, inu))
    ctx = segments.Ctx(inundation=inu, munis=munis, find_cands=find_cands)

    if (out / "p").exists():
        shutil.rmtree(out / "p")
    index, stops_out, trips_out = [], {}, {}
    pattern_docs: list[dict] = []  # 全体の地図（overview.json）を作るため
    stop_wet: dict[str, bool] = {}   # まわり（入ってくる・出ていく区間）に浸水する区間がある停留所
    stop_shape: dict[str, list] = {}  # 停留所を通る最初の系統の道すじ（向きを出すため）
    n_wet = n_nocand = n_noarr = 0
    for feed in feeds:
        for sid, s in feed.stops.items():
            if sid in stops_out:
                raise ValueError(f"停留所の番号が GTFS どうしで重なっています: {sid}")
        for i, p in enumerate(feed.patterns, start=1):
            pd = segments.build_pattern(p, feed.stops, ctx)
            _dump(out / "p" / f"{p.id}.json", pd)
            pattern_docs.append(pd)
            segs = pd["segments"]
            wet = [s for s in segs if s["depth"] is not None]
            n_wet += len(wet)
            n_nocand += sum(1 for s in wet if not s["cands"])
            n_noarr += sum(1 for s in wet if s["arrival_min"] is None)
            arrivals = [s["arrival_min"] for s in segs if s["arrival_min"] is not None]
            index.append({
                "id": p.id, "feed": p.feed, "route_name": p.route_name, "headsign": p.headsign,
                "direction_id": p.direction_id, "trips_per_day": p.trips_per_day, "n_segments": len(segs),
                "inundated_m": round(sum(s["inundated_m"] for s in segs), 1),
                "min_arrival_min": min(arrivals) if arrivals else None,
                "shape_is_estimated": p.shape_is_estimated,
                "brief": [[s["arrival_min"], [c["dist_m"] for c in s["cands"]], s["run_min"], int(s["depth"] is not None)]
                          for s in segs],
            })
            for k, sid in enumerate(p.stop_ids):
                seg = min(k, len(segs) - 1)
                st = feed.stops[sid]
                entry = stops_out.setdefault(sid, {"name": st.name, "lon": round(st.lon, 6), "lat": round(st.lat, 6), "at": []})
                ref = {"p": p.id, "seg": seg}
                if ref not in entry["at"]:
                    entry["at"].append(ref)
                near = [segs[j] for j in (k - 1, k) if 0 <= j < len(segs)]
                stop_wet[sid] = stop_wet.get(sid, False) or any(x["depth"] is not None for x in near)
                stop_shape.setdefault(sid, p.shape)
            if feed.key == "bus":
                for t in p.trip_ids:
                    trips_out[t] = p.id
            if i % 10 == 0:
                log(f"  {feed.key}: {i}/{len(feed.patterns)} パターン（{time.time() - t0:.0f} 秒）")

    for sid, entry in stops_out.items():
        if stop_wet.get(sid) or inu.covers(*segments.to_xy([(entry["lon"], entry["lat"])])[0]):
            entry["sheet"] = segments.stop_sheet(entry["lon"], entry["lat"], stop_shape[sid], ctx)
    _dump(out / "index.json", {"patterns": index, "riders": {"bus": None, "tram": None}})
    _dump(out / "stops.json", stops_out)
    _dump(out / "trips.json", trips_out)
    overview.write_overview(out, pattern_docs, stops_out)
    _dump(out / "meta.json", {
        "built_at": datetime.now(JST).strftime("%Y-%m-%d"),
        "sources": _sources(feeds, road_files, shelter_files),
        "arrival": {"values": ARRIVAL_MIN, "source": ARRIVAL_SOURCE, "url": ARRIVAL_URL},
        "params": {"step_m": 25, "cutoff_m": 3000, "candidates": 3, "outside_margin_m": OUTSIDE_MARGIN_M},
        "notes": [LINKS_NOTE],
    })
    size = sum(f.stat().st_size for f in out.rglob("*.json"))
    summary = {"patterns": len(index), "inundated_segments": n_wet, "no_candidate": n_nocand,
               "no_arrival": n_noarr, "bytes": size, "seconds": round(time.time() - t0)}
    log(f"パターン {len(index)}、浸水する区間 {n_wet}、候補のない浸水区間 {n_nocand}、"
        f"到達時間の表にない浸水区間 {n_noarr}、出力 {size / 1e6:.1f}MB（{summary['seconds']} 秒）")
    return summary


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--raw", default="data_raw/kukan")
    ap.add_argument("--out", default="docs/kukan/data")
    a = ap.parse_args(argv)
    build(Path(a.raw), Path(a.out))


if __name__ == "__main__":
    main()
