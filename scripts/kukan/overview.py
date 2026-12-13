"""全体の地図のデータ（overview.json）。

全系統の区間を、同じ「どこから・どこまで・線」ごとに1本にまとめる。地図の入口の画面で、
どの区間をどの系統が通るかを描くため。計算はしない（判定はブラウザで今の calc.js が出す）。

    python -I scripts/kukan/overview.py docs/kukan/data
"""
from __future__ import annotations

import json
import sys
from pathlib import Path


def _r5(v: float) -> float:
    return round(float(v), 5)


def build_overview(pattern_docs: list[dict], stops: dict[str, dict]) -> dict:
    segs: list[dict] = []
    by_key: dict[tuple, dict] = {}
    patterns: dict[str, dict] = {}
    for doc in pattern_docs:
        pid = doc["id"]
        names = [s["name"] for s in doc.get("stops", [])]
        patterns[pid] = {"route_id": doc.get("route_id", ""),
                         "first": names[0] if names else "", "last": names[-1] if names else ""}
        for k, seg in enumerate(doc["segments"]):
            line = [[_r5(lon), _r5(lat)] for lon, lat in seg["line"]]
            key = (seg["from"], seg["to"], tuple(map(tuple, line)))
            entry = by_key.get(key)
            if entry is None:
                entry = {"from": seg["from"], "to": seg["to"], "line": line, "refs": []}
                by_key[key] = entry
                segs.append(entry)
            entry["refs"].append([pid, k])
    lean = {sid: {"name": s["name"], "lon": _r5(s["lon"]), "lat": _r5(s["lat"])} for sid, s in stops.items()}
    return {"segments": segs, "patterns": patterns, "stops": lean}


def write_overview(data_dir: Path, pattern_docs: list[dict], stops: dict[str, dict]) -> Path:
    out = Path(data_dir) / "overview.json"
    out.write_text(json.dumps(build_overview(pattern_docs, stops), ensure_ascii=False, separators=(",", ":")),
                   encoding="utf-8")
    return out


def main(argv=None) -> None:
    argv = sys.argv[1:] if argv is None else argv
    data_dir = Path(argv[0] if argv else "docs/kukan/data")
    docs = [json.loads(p.read_text(encoding="utf-8")) for p in sorted((data_dir / "p").glob("*.json"))]
    stops = json.loads((data_dir / "stops.json").read_text(encoding="utf-8"))
    out = write_overview(data_dir, docs, stops)
    print(f"{out}：{out.stat().st_size} バイト")


if __name__ == "__main__":
    main()
