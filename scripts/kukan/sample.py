"""系統の線を一定の間隔の点に分け、停留所で区間に割る。座標は EPSG:6672（m）。"""

from __future__ import annotations

from bisect import bisect_right

from pyproj import Transformer
from shapely.geometry import LineString, Point
from shapely.ops import substring

_TO_XY = Transformer.from_crs(4326, 6672, always_xy=True)
_TO_LL = Transformer.from_crs(6672, 4326, always_xy=True)


def to_xy(lonlat: list[tuple[float, float]]) -> list[tuple[float, float]]:
    xs, ys = _TO_XY.transform([p[0] for p in lonlat], [p[1] for p in lonlat])
    return list(zip(xs, ys))


def to_lonlat(xy: list[tuple[float, float]]) -> list[tuple[float, float]]:
    lons, lats = _TO_LL.transform([p[0] for p in xy], [p[1] for p in xy])
    return list(zip(lons, lats))


def densify(xy_line: list[tuple[float, float]], step_m: float = 25.0) -> list[tuple[float, float, float]]:
    line = LineString(xy_line)
    total = line.length
    out = []
    s = 0.0
    while s < total:
        p = line.interpolate(s)
        out.append((p.x, p.y, s))
        s += step_m
    end = line.interpolate(total)
    out.append((end.x, end.y, total))
    return out


def stop_chainages(xy_line: list[tuple[float, float]], stop_xy: list[tuple[float, float]]) -> list[float]:
    """停留所を順に、前の停留所より後ろの部分の線だけで一番近い位置に投影する。"""
    line = LineString(xy_line)
    total = line.length
    out: list[float] = []
    prev = 0.0
    for x, y in stop_xy:
        if prev >= total:
            out.append(total)
            continue
        rest = substring(line, prev, total)
        s = prev + rest.project(Point(x, y)) if rest.length > 0 else prev
        out.append(s)
        prev = s
    return out


def segment_of(chainages: list[float], s: float) -> int:
    """区間 k は停留所 k と k+1 のあいだ。終点ちょうどは最後の区間に入れる。"""
    k = bisect_right(chainages, s) - 1
    return max(0, min(k, len(chainages) - 2))
