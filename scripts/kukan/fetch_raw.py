"""区間の津波避難：元データを落とす手順。

落とす前に、ファイル名・URL・見込みの大きさ（タイルは枚数）を表示し、--yes がなければ止まる。
置き場所は data_raw/kukan/ の下（git に入れない）。

使い方:
  python -I scripts/kukan/fetch_raw.py gtfs --raw data_raw/kukan [--yes]
  python -I scripts/kukan/fetch_raw.py ksj --raw data_raw/kukan [--yes]
  python -I scripts/kukan/fetch_raw.py links --raw data_raw/kukan [--yes]
  python -I scripts/kukan/fetch_raw.py shelters --raw data_raw/kukan [--yes]   # gtfs のあと
  （roads は系統の形と浸水域が要るので build 側の roads_fetch.py で落とす）
"""

from __future__ import annotations

import argparse
import csv
import io
import json
import math
import sys
import time
import urllib.error
import urllib.request
import zipfile
from pathlib import Path

from pyproj import Transformer
from shapely.geometry import LineString, box
from shapely.ops import transform

UA = "kukan-build/1.0 (static site preprocessing)"
TO_XY = Transformer.from_crs(4326, 6672, always_xy=True)
TO_LL = Transformer.from_crs(6672, 4326, always_xy=True)

GTFS_FEEDS = {
    "bus": "https://api.gtfs-data.jp/v2/organizations/tosaden-kotsu/feeds/GTFS-Tosadentraffic_Regularbus",
    "tram": "https://api.gtfs-data.jp/v2/organizations/tosaden-kotsu/feeds/GTFS-Tosadentraffic_Streetcar",
}
KSJ_FILES = {
    "A40": ("https://nlftp.mlit.go.jp/ksj/gml/data/A40/A40-16/A40-16_39_GML.zip", 35.6),
    "N03": ("https://nlftp.mlit.go.jp/ksj/gml/data/N03/N03-2025/N03-20250101_39_GML.zip", 8.7),
}
LINKS_PACKAGE = "https://www.geospatial.jp/ckan/api/3/action/package_show?id=links-ippanryokyaku-2025"
LINKS_PREFIXES = ("01_", "99_")
GSI_XYZ = "https://cyberjapandata.gsi.go.jp/xyz/"


# ---- タイルの計算 ----

def tile_xy(lon: float, lat: float, z: int) -> tuple[int, int]:
    n = 2 ** z
    x = int((lon + 180.0) / 360.0 * n)
    r = math.radians(lat)
    y = int((1.0 - math.log(math.tan(r) + 1.0 / math.cos(r)) / math.pi) / 2.0 * n)
    return x, y


def tile_bounds(x: int, y: int, z: int) -> tuple[float, float, float, float]:
    n = 2 ** z

    def lat_of(yy: int) -> float:
        return math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * yy / n))))

    return (x / n * 360.0 - 180.0, lat_of(y + 1), (x + 1) / n * 360.0 - 180.0, lat_of(y))


def tiles_for_bbox(bbox: tuple[float, float, float, float], z: int) -> list[tuple[int, int]]:
    w, s, e, n = bbox
    x0, y0 = tile_xy(w, n, z)
    x1, y1 = tile_xy(e, s, z)
    return [(x, y) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)]


def tiles_along(lines_lonlat: list[list[tuple[float, float]]], buffer_m: float, z: int) -> set[tuple[int, int]]:
    out: set[tuple[int, int]] = set()
    for line in lines_lonlat:
        if len(line) < 2:
            continue
        geom_xy = transform(TO_XY.transform, LineString(line))
        area_xy = geom_xy.buffer(buffer_m) if buffer_m > 0 else geom_xy
        area_ll = transform(TO_LL.transform, area_xy)
        for x, y in tiles_for_bbox(area_ll.bounds, z):
            if box(*tile_bounds(x, y, z)).intersects(area_ll):
                out.add((x, y))
    return out


# ---- 取得 ----

def http_get(url: str, timeout: int = 120) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def save(path: Path, data: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)
    print(f"  saved {path} ({len(data) / 1e6:.2f}MB)")


def confirm(items: list[str], yes: bool) -> bool:
    print("落とすもの:")
    for it in items:
        print("  -", it)
    if not yes:
        print("--yes がないので止めます。")
    return yes


def cmd_gtfs(raw: Path, yes: bool) -> None:
    plan = []
    for key, api in GTFS_FEEDS.items():
        meta = json.loads(http_get(api))["body"]
        f = meta["gtfs_files"][0]
        plan.append((key, f["gtfs_url"], f"{meta['feed_name']} {f['from_date']}〜{f['to_date']} ({meta['feed_license']})"))
    if not confirm([f"{k}.zip ← {d} {u.split('?')[0]}" for k, u, d in plan], yes):
        return
    for key, url, _ in plan:
        save(raw / "gtfs" / f"{key}.zip", http_get(url))


def cmd_ksj(raw: Path, yes: bool) -> None:
    if not confirm([f"{n}: {u} (約{mb}MB)" for n, (u, mb) in KSJ_FILES.items()], yes):
        return
    for name, (url, _) in KSJ_FILES.items():
        data = http_get(url, timeout=600)
        save(raw / "ksj" / Path(url).name, data)
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            dest = raw / "ksj" / name
            for member in z.namelist():
                target = (dest / member).resolve()
                if not str(target).startswith(str(dest.resolve())):
                    raise RuntimeError(f"zip の中に外へ出るパス: {member}")
            z.extractall(dest)
        print(f"  extracted to {raw / 'ksj' / name}")


def cmd_links(raw: Path, yes: bool) -> None:
    res = json.loads(http_get(LINKS_PACKAGE))["result"]["resources"]
    picks = [r for r in res if r["name"].startswith(LINKS_PREFIXES)]
    if not confirm([f"{r['name']} ({(r.get('size') or 0) / 1e6:.1f}MB)" for r in picks], yes):
        return
    for r in picks:
        save(raw / "links" / r["name"], http_get(r["url"], timeout=300))


def stops_bbox(raw: Path) -> tuple[float, float, float, float]:
    lons, lats = [], []
    for key in GTFS_FEEDS:
        zp = raw / "gtfs" / f"{key}.zip"
        if not zp.exists():
            continue
        with zipfile.ZipFile(zp) as z:
            rows = csv.DictReader(io.TextIOWrapper(z.open("stops.txt"), encoding="utf-8-sig"))
            for row in rows:
                lons.append(float(row["stop_lon"]))
                lats.append(float(row["stop_lat"]))
    if not lons:
        raise SystemExit("先に gtfs を落としてください。")
    return min(lons), min(lats), max(lons), max(lats)


def fetch_tiles(raw: Path, layer: str, z: int, tiles: list[tuple[int, int]], yes: bool, est_kb: int) -> None:
    todo = [t for t in sorted(tiles) if not (raw / "tiles" / layer / str(z) / str(t[0]) / f"{t[1]}.geojson").exists()]
    if not confirm([f"{layer} z{z}: {len(todo)} 枚（全体 {len(tiles)} 枚、見込み 約{len(todo) * est_kb / 1000:.1f}MB）"], yes):
        return
    got = missing = 0
    for x, y in todo:
        url = f"{GSI_XYZ}{layer}/{z}/{x}/{y}.geojson"
        try:
            data = http_get(url, timeout=60)
            p = raw / "tiles" / layer / str(z) / str(x) / f"{y}.geojson"
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_bytes(data)
            got += 1
        except urllib.error.HTTPError as e:
            if e.code != 404:
                raise
            missing += 1
        time.sleep(0.2)
    print(f"  {layer}: 取得 {got} 枚、データなし {missing} 枚")


def cmd_shelters(raw: Path, yes: bool) -> None:
    w, s, e, n = stops_bbox(raw)
    pad = 0.05  # 約5km
    tiles = tiles_for_bbox((w - pad, s - pad, e + pad, n + pad), 10)
    fetch_tiles(raw, "skhb05", 10, tiles, yes, est_kb=60)


def main(argv: list[str] | None = None) -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("what", choices=["gtfs", "ksj", "links", "shelters"])
    ap.add_argument("--raw", default="data_raw/kukan")
    ap.add_argument("--yes", action="store_true")
    a = ap.parse_args(argv)
    raw = Path(a.raw)
    {"gtfs": cmd_gtfs, "ksj": cmd_ksj, "links": cmd_links, "shelters": cmd_shelters}[a.what](raw, a.yes)


if __name__ == "__main__":
    sys.exit(main())
