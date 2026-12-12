"""道路のつながり（国土地理院 道路中心線）と、点から近い逃げる先の候補。座標は EPSG:6672（m）。"""

from __future__ import annotations

import heapq
import json
import math
from dataclasses import dataclass
from typing import Callable, Hashable

import networkx as nx
import numpy as np
import shapely
from pyproj import Transformer

_TO_XY = Transformer.from_crs(4326, 6672, always_xy=True)
OUTSIDE_NAME = "浸水想定区域の外"
_DIRS = ["北", "北東", "東", "南東", "南", "南西", "西", "北西"]


@dataclass
class Shelter:
    id: str
    name: str
    address: str
    x: float
    y: float
    snap_m: float = 0.0  # 道の節点から建物までのまっすぐの長さ


@dataclass
class Candidate:
    kind: str  # "shelter" | "outside"
    id: str
    name: str
    dist_m: float
    x: float
    y: float


def _key(x: float, y: float) -> tuple[float, float]:
    return (round(x * 2) / 2, round(y * 2) / 2)


def _is_expressway(props: dict) -> bool:
    return "高速" in str(props.get("rdCtg", "")) or props.get("motorway") == 1


def build_graph(geojson_paths: list[str]) -> nx.Graph:
    g = nx.Graph()
    for path in geojson_paths:
        with open(path, encoding="utf-8") as f:
            fc = json.load(f)
        for feat in fc.get("features", []):
            geom = feat.get("geometry") or {}
            if _is_expressway(feat.get("properties") or {}):
                continue
            parts = [geom["coordinates"]] if geom.get("type") == "LineString" else (
                geom["coordinates"] if geom.get("type") == "MultiLineString" else [])
            for coords in parts:
                if len(coords) < 2:
                    continue
                xs, ys = _TO_XY.transform([c[0] for c in coords], [c[1] for c in coords])
                nodes = [_key(x, y) for x, y in zip(xs, ys)]
                for a, b in zip(nodes, nodes[1:]):
                    if a != b:
                        g.add_edge(a, b, weight=math.dist(a, b))
    return g


def load_shelters(geojson_paths: list[str]) -> list[Shelter]:
    seen: dict[tuple[str, float, float], tuple[str, float, float]] = {}
    for path in geojson_paths:
        with open(path, encoding="utf-8") as f:
            fc = json.load(f)
        for feat in fc.get("features", []):
            lon, lat = feat["geometry"]["coordinates"][:2]
            p = feat.get("properties") or {}
            seen.setdefault((p.get("name", ""), round(lon, 6), round(lat, 6)), (p.get("address", ""), lon, lat))
    out = []
    for i, ((name, _, _), (addr, lon, lat)) in enumerate(sorted(seen.items(), key=lambda kv: kv[0]), start=1):
        x, y = _TO_XY.transform(lon, lat)
        out.append(Shelter(f"s{i:04d}", name, addr, x, y))
    return out


class Snapper:
    def __init__(self, g: nx.Graph):
        self.nodes = list(g.nodes)
        arr = np.array(self.nodes, dtype=float).reshape(-1, 2)
        self.tree = shapely.STRtree(shapely.points(arr[:, 0], arr[:, 1]))

    def nearest(self, x: float, y: float) -> tuple[Hashable, float]:
        i = int(self.tree.nearest(shapely.Point(x, y)))
        n = self.nodes[i]
        return n, math.dist(n, (x, y))


def candidates(g: nx.Graph, start: Hashable, start_offset_m: float, shelter_at: dict[Hashable, list[Shelter]],
               is_outside: Callable[[Hashable], bool], cutoff_m: float = 3000, k: int = 3) -> list[Candidate]:
    """start から道にそって近い順に広げ、逃げる先を最大 k 件。浸水域の外は最初の1つだけ。"""
    out: list[Candidate] = []
    best = {start: 0.0}
    heap = [(0.0, 0, start)]
    tie = 1
    done = set()
    got_outside = False
    got_shelters: set[str] = set()
    while heap and len(out) < k:
        d, _, n = heapq.heappop(heap)
        if n in done:
            continue
        if d > cutoff_m:
            break
        done.add(n)
        if not got_outside and is_outside(n):
            out.append(Candidate("outside", "outside", OUTSIDE_NAME, d + start_offset_m, n[0], n[1]))
            got_outside = True
        for s in shelter_at.get(n, []):
            if s.id not in got_shelters and len(out) < k:
                out.append(Candidate("shelter", s.id, s.name, d + start_offset_m + s.snap_m, s.x, s.y))
                got_shelters.add(s.id)
        for nb, attr in g[n].items():
            nd = d + attr["weight"]
            if nd <= cutoff_m and nd < best.get(nb, math.inf):
                best[nb] = nd
                heapq.heappush(heap, (nd, tie, nb))
                tie += 1
    out.sort(key=lambda c: c.dist_m)
    return out[:k]


def bearing_label(from_xy: tuple[float, float], to_xy: tuple[float, float]) -> str:
    dx, dy = to_xy[0] - from_xy[0], to_xy[1] - from_xy[1]
    deg = (math.degrees(math.atan2(dx, dy)) + 360.0) % 360.0
    return _DIRS[int((deg + 22.5) // 45) % 8]
