"""道路中心線のタイル（国土地理院 experimental_rdcl、ズーム16）を、浸水する区間の周りだけ落とす。

範囲：とさでんの全パターンの線のうち A40 の浸水域に入る部分を、候補を探す上限と同じ 3000m 太らせた範囲。
使い方: python -I scripts/kukan/roads_fetch.py --raw data_raw/kukan [--yes]
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

import numpy as np

# python -I はスクリプトの置き場所を探さないので、自分の置き場所だけを足す（データの置き場所は足さない）
sys.path.insert(0, str(Path(__file__).resolve().parent))

import gtfs
import hazard
import sample
from fetch_raw import fetch_tiles, tiles_along

BUFFER_M = 3000.0


def inundated_pieces(points, mask):
    pieces, cur = [], []
    for p, m in zip(points, mask):
        if m:
            cur.append(p)
        elif cur:
            pieces.append(cur if len(cur) > 1 else [cur[0], cur[0]])
            cur = []
    if cur:
        pieces.append(cur if len(cur) > 1 else [cur[0], cur[0]])
    return pieces


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--raw", default="data_raw/kukan")
    ap.add_argument("--yes", action="store_true")
    a = ap.parse_args(argv)
    raw = Path(a.raw)
    inu = hazard.Inundation(str(next((raw / "ksj" / "A40").glob("*.shp"))))
    lines = []
    for key in ("bus", "tram"):
        zp = raw / "gtfs" / f"{key}.zip"
        if not zp.exists():
            continue
        for p in gtfs.load_feed(str(zp), key).patterns:
            pts = sample.densify(sample.to_xy(p.shape), 50.0)
            xs, ys = np.array([q[0] for q in pts]), np.array([q[1] for q in pts])
            mask = inu.covers_many(xs, ys)
            for piece in inundated_pieces([(q[0], q[1]) for q in pts], mask):
                lines.append(sample.to_lonlat(piece))
    tiles = tiles_along(lines, BUFFER_M, 16)
    fetch_tiles(raw, "experimental_rdcl", 16, sorted(tiles), a.yes, est_kb=25)


if __name__ == "__main__":
    main()
