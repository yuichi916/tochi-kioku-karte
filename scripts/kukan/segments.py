"""パターンごとの区間の結果：浸水の深さ・到達時間（B）・逃げる先。区間はいちばん悪い点で代表させる。"""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Any, Callable, Hashable

from shapely.geometry import LineString, Point
from shapely.ops import substring

from arrival import arrival_for
from gtfs import Pattern, Stop
from network import Candidate, Snapper, bearing_label, candidates
from sample import densify, segment_of, stop_chainages, to_lonlat, to_xy

SPEED_NORMAL = 1.0  # m/s。代表の点を選ぶときの速さ（画面では設定で変えられる）


@dataclass
class Ctx:
    inundation: Any  # .depth_at(x, y) -> str | None
    munis: Any  # .key_at(x, y) -> str | None
    find_cands: Callable[[float, float], list[Candidate]]


def make_finder(graph, snapper: Snapper, shelter_at: dict[Hashable, list], is_outside: Callable[[Hashable], bool],
                cutoff_m: float = 3000, k: int = 3) -> Callable[[float, float], list[Candidate]]:
    """点 → 候補。点は一番近い道の線の上へ寄せ、線の両端から広げる（近い節点へ寄せると、高架の下の道や
    川向こうの道へ寄ってしまうことがある）。系統どうしで同じ道を通るので、線と 1m 刻みの位置で結果を覚えておく。"""
    cache: dict[tuple, list[Candidate]] = {}

    def find(x: float, y: float, heading: tuple[float, float] | None = None) -> list[Candidate]:
        u, v, du, dv, off = snapper.nearest_edge(x, y, heading)
        key = (u, v, round(du))
        if key not in cache:
            cache[key] = candidates(graph, {u: du, v: dv}, 0.0, shelter_at, is_outside, cutoff_m=cutoff_m, k=k)
        return [Candidate(c.kind, c.id, c.name, c.dist_m + off, c.x, c.y) for c in cache[key]]

    return find


def cand_dicts(cands: list[Candidate], x: float, y: float) -> list[dict]:
    """候補を JSON 用に。方角は (x, y) から測る。"""
    return [{"kind": c.kind, "id": c.id, "name": c.name, "dist_m": int(round(c.dist_m)),
             "bearing": bearing_label((x, y), (c.x, c.y)),
             "lon": _ll((c.x, c.y))[0], "lat": _ll((c.x, c.y))[1]} for c in cands]


def stop_sheet(lon: float, lat: float, shape_lonlat: list, ctx: Ctx) -> dict:
    """停留所の掲示の中身。停留所そのものの位置から逃げる先を探し、方角もそこから測る。"""
    x, y = to_xy([(lon, lat)])[0]
    line = LineString(to_xy(shape_lonlat))
    s = line.project(Point(x, y))
    p0, p1 = line.interpolate(max(0.0, s - 5.0)), line.interpolate(min(line.length, s + 5.0))
    cands = ctx.find_cands(x, y, (p1.x - p0.x, p1.y - p0.y))
    muni = ctx.munis.key_at(x, y)
    return {"depth": ctx.inundation.depth_at(x, y), "muni": muni, "arrival_min": arrival_for(muni),
            "cands": cand_dicts(cands, x, y)}


def _ll(p: tuple[float, float]) -> list[float]:
    lon, lat = to_lonlat([p])[0]
    return [round(lon, 6), round(lat, 6)]


def build_pattern(pattern: Pattern, stops: dict[str, Stop], ctx: Ctx, step_m: float = 25.0) -> dict:
    xy_line = to_xy(pattern.shape)
    line = LineString(xy_line)
    stop_xy = to_xy([(stops[s].lon, stops[s].lat) for s in pattern.stop_ids])
    ch = stop_chainages(xy_line, stop_xy)
    n_seg = len(ch) - 1

    worst: list[tuple[float, dict] | None] = [None] * n_seg
    wet_count = [0] * n_seg
    for x, y, s in densify(xy_line, step_m):
        k = segment_of(ch, s)
        depth = ctx.inundation.depth_at(x, y)
        if depth is None:
            continue
        wet_count[k] += 1
        muni = ctx.munis.key_at(x, y)
        arr = arrival_for(muni)
        p0, p1 = line.interpolate(max(0.0, s - 5.0)), line.interpolate(min(line.length, s + 5.0))
        cands = ctx.find_cands(x, y, (p1.x - p0.x, p1.y - p0.y))
        a = arr if arr is not None else 0.0
        metric = (a - cands[0].dist_m / SPEED_NORMAL / 60.0) if cands else -math.inf
        if worst[k] is None or metric < worst[k][0]:
            worst[k] = (metric, {"x": x, "y": y, "depth": depth, "muni": muni, "arrival": arr, "cands": cands})

    segments = []
    for k in range(n_seg):
        s0, s1 = ch[k], ch[k + 1]
        piece = substring(line, s0, s1) if s1 > s0 else LineString([line.interpolate(s0), line.interpolate(s0)])
        simple = piece.simplify(5.0) if piece.length > 0 else piece
        coords = [_ll(c) for c in simple.coords]
        seg = {
            "i": k, "from": pattern.stop_ids[k], "to": pattern.stop_ids[k + 1],
            "len_m": round(s1 - s0, 1), "inundated_m": round(min(wet_count[k] * step_m, s1 - s0), 1),
            "run_min": pattern.seg_minutes[k] if k < len(pattern.seg_minutes) else None,
            "depth": None, "arrival_min": None, "muni": None, "worst": None, "cands": [], "line": coords,
        }
        if worst[k] is not None:
            w = worst[k][1]
            wll = _ll((w["x"], w["y"]))
            seg.update({
                "depth": w["depth"], "arrival_min": w["arrival"], "muni": w["muni"],
                "worst": {"lon": wll[0], "lat": wll[1]},
                "cands": cand_dicts(w["cands"], w["x"], w["y"]),
            })
        segments.append(seg)

    return {
        "id": pattern.id, "feed": pattern.feed, "route_id": pattern.route_id, "route_name": pattern.route_name,
        "headsign": pattern.headsign, "direction_id": pattern.direction_id,
        "shape_is_estimated": pattern.shape_is_estimated, "trips_per_day": pattern.trips_per_day,
        "stops": [{"id": s, "name": stops[s].name} for s in pattern.stop_ids],
        "segments": segments,
    }
