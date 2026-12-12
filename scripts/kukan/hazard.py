"""浸水の深さ（国土数値情報 A40）と市町村（N03）を、EPSG:6672 の点から引く。"""

from __future__ import annotations

import math
import re

import numpy as np
import shapefile
import shapely
from pyproj import Transformer
from shapely.geometry import Point, shape

_TO_XY = Transformer.from_crs(4326, 6672, always_xy=True)
_TO_LL = Transformer.from_crs(6672, 4326, always_xy=True)

DEPTH_FIELD = "A40_003"
_T = "～"  # A40 の区分の文字に使われている全角の波線
DEPTH_ORDER = [
    f"0.01m以上 {_T} 0.3m未満", f"0.3m以上 {_T} 1m未満", f"1m以上 {_T} 2m未満", f"2m以上 {_T} 3m未満",
    f"3m以上 {_T} 5m未満", f"5m以上 {_T} 10m未満", f"10m以上 {_T} 15m未満", f"15m以上 {_T} 20m未満", "20m以上",
]


def depth_rank(label: str) -> float:
    """区分の下の値（m）。並べ替えに使う。読めない区分は -1。"""
    m = re.match(r"\s*([\d.]+)m以上", label or "")
    return float(m.group(1)) if m else -1.0


def _project(geoms: np.ndarray) -> np.ndarray:
    def f(coords: np.ndarray) -> np.ndarray:
        x, y = _TO_XY.transform(coords[:, 0], coords[:, 1])
        return np.column_stack([x, y])
    return shapely.transform(geoms, f)


def _read(shp_path: str, encodings: tuple[str, ...]) -> tuple[np.ndarray, list[list]]:
    last = None
    for enc in encodings:
        try:
            sf = shapefile.Reader(shp_path, encoding=enc)
            records = [list(r) for r in sf.iterRecords()]
            geoms = np.array([shape(s.__geo_interface__) for s in sf.iterShapes()], dtype=object)
            fields = [f[0] for f in sf.fields[1:]]
            sf.close()
            return _project(geoms), [dict(zip(fields, r)) for r in records]
        except UnicodeDecodeError as e:
            last = e
    raise last  # type: ignore[misc]


class Inundation:
    def __init__(self, shp_path: str, depth_field: str = DEPTH_FIELD):
        self.geoms, recs = _read(shp_path, ("cp932", "utf-8"))
        self.labels = [r[depth_field] for r in recs]
        self.ranks = np.array([depth_rank(lb) for lb in self.labels])
        self.tree = shapely.STRtree(self.geoms)

    def depth_at(self, x: float, y: float) -> str | None:
        idx = self.tree.query(Point(x, y), predicate="intersects")
        if len(idx) == 0:
            return None
        best = idx[np.argmax(self.ranks[idx])]
        return self.labels[best]

    def covers(self, x: float, y: float) -> bool:
        return len(self.tree.query(Point(x, y), predicate="intersects")) > 0

    def surrounded(self, x: float, y: float, radius_m: float = 300.0, rays: int = 16, need: int = 14) -> bool:
        """まわりを浸水に囲まれているか。rays 本の方向に radius_m の線を引き、need 本以上が浸水の面に当たれば囲まれている。
        A40 は川の水面に面を描かないので、川筋の細い乾いた帯や、浸水の中の小さな島を「外」と取り違えないために使う。"""
        lines = shapely.linestrings([[(x, y), (x + radius_m * math.cos(2 * math.pi * k / rays),
                                               y + radius_m * math.sin(2 * math.pi * k / rays))] for k in range(rays)])
        li, _ = self.tree.query(lines, predicate="intersects")
        return len(set(li.tolist())) >= need

    def covers_many(self, xs: np.ndarray, ys: np.ndarray) -> np.ndarray:
        pts = shapely.points(xs, ys)
        hit = np.zeros(len(pts), dtype=bool)
        pi, _ = self.tree.query(pts, predicate="intersects")
        hit[pi] = True
        return hit

    def bbox_lonlat(self) -> tuple[float, float, float, float]:
        x0, y0, x1, y1 = shapely.total_bounds(self.geoms)
        (w, e), (s, n) = _TO_LL.transform([x0, x1], [y0, y1])
        return w, s, e, n


class Municipalities:
    def __init__(self, shp_path: str):
        self.geoms, recs = _read(shp_path, ("utf-8", "cp932"))
        self.keys = [(r.get("N03_003") or "") + (r.get("N03_004") or "") for r in recs]
        self.tree = shapely.STRtree(self.geoms)

    def key_at(self, x: float, y: float) -> str | None:
        idx = self.tree.query(Point(x, y), predicate="intersects")
        return self.keys[idx[0]] if len(idx) else None
