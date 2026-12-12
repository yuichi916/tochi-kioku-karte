"""GTFS を読み、系統のパターン（停留所の並びが同じ便のまとまり）にする。"""

from __future__ import annotations

import csv
import hashlib
import io
import zipfile
from collections import defaultdict
from dataclasses import dataclass, field

DAY_KEYS = ("weekday", "saturday", "holiday")


@dataclass
class Stop:
    id: str
    name: str
    lon: float
    lat: float


@dataclass
class Pattern:
    id: str
    feed: str
    route_id: str
    route_name: str
    direction_id: int
    headsign: str
    stop_ids: list[str]
    shape: list[tuple[float, float]]
    shape_is_estimated: bool
    trip_ids: list[str]
    trips_per_day: dict[str, int]
    seg_minutes: list[float] = field(default_factory=list)


@dataclass
class Feed:
    key: str
    stops: dict[str, Stop]
    patterns: list[Pattern]
    valid_from: str
    valid_to: str


def _rows(z: zipfile.ZipFile, name: str) -> list[dict[str, str]]:
    if name not in z.namelist():
        return []
    return list(csv.DictReader(io.TextIOWrapper(z.open(name), encoding="utf-8-sig")))


def _sec(t: str) -> int:
    h, m, s = (int(x) for x in t.split(":"))
    return h * 3600 + m * 60 + s


def _date(d: str) -> str:
    return f"{d[:4]}-{d[4:6]}-{d[6:]}"


def _days_of(cal: dict[str, str]) -> set[str]:
    out = set()
    if any(cal.get(d) == "1" for d in ("monday", "tuesday", "wednesday", "thursday", "friday")):
        out.add("weekday")
    if cal.get("saturday") == "1":
        out.add("saturday")
    if cal.get("sunday") == "1":
        out.add("holiday")
    return out


def load_feed(zip_path: str, key: str) -> Feed:
    with zipfile.ZipFile(zip_path) as z:
        stops = {r["stop_id"]: Stop(r["stop_id"], r["stop_name"], float(r["stop_lon"]), float(r["stop_lat"]))
                 for r in _rows(z, "stops.txt")}
        routes = {r["route_id"]: (r.get("route_short_name") or r.get("route_long_name") or r["route_id"])
                  for r in _rows(z, "routes.txt")}
        cal_rows = _rows(z, "calendar.txt")
        days = {r["service_id"]: _days_of(r) for r in cal_rows}
        trips = {r["trip_id"]: r for r in _rows(z, "trips.txt")}
        times: dict[str, list[tuple[int, str, int]]] = defaultdict(list)
        for r in _rows(z, "stop_times.txt"):
            times[r["trip_id"]].append((int(r["stop_sequence"]), r["stop_id"], _sec(r["departure_time"] or r["arrival_time"])))
        shapes: dict[str, list[tuple[int, float, float]]] = defaultdict(list)
        for r in _rows(z, "shapes.txt"):
            shapes[r["shape_id"]].append((int(r["shape_pt_sequence"]), float(r["shape_pt_lon"]), float(r["shape_pt_lat"])))

    groups: dict[tuple[str, int, tuple[str, ...]], list[str]] = defaultdict(list)
    for tid, st in times.items():
        if tid not in trips:
            continue
        st.sort()
        t = trips[tid]
        direction = int(t["direction_id"]) if (t.get("direction_id") or "").strip() else 0
        groups[(t["route_id"], direction, tuple(s[1] for s in st))].append(tid)

    patterns = []
    for (route_id, direction, seq), tids in groups.items():
        tids.sort(key=lambda tid: times[tid][0][2])
        mid = tids[len(tids) // 2]
        st = times[mid]
        seg_minutes = [round((st[i + 1][2] - st[i][2]) / 60.0, 2) for i in range(len(st) - 1)]
        per_day = {k: 0 for k in DAY_KEYS}
        for tid in tids:
            for d in days.get(trips[tid]["service_id"], set()):
                per_day[d] += 1
        shape_id = trips[mid].get("shape_id") or next((trips[t].get("shape_id") for t in tids if trips[t].get("shape_id")), "")
        if shape_id and shapes.get(shape_id):
            shape = [(lon, lat) for _, lon, lat in sorted(shapes[shape_id])]
            estimated = False
        else:
            shape = [(stops[s].lon, stops[s].lat) for s in seq]
            estimated = True
        digest = hashlib.sha1(f"{route_id}|{direction}|{','.join(seq)}".encode("utf-8")).hexdigest()[:8]
        patterns.append(Pattern(
            id=f"{key}-{digest}", feed=key, route_id=route_id, route_name=routes.get(route_id, route_id),
            direction_id=direction, headsign=trips[mid].get("trip_headsign", ""), stop_ids=list(seq),
            shape=shape, shape_is_estimated=estimated, trip_ids=tids, trips_per_day=per_day,
            seg_minutes=seg_minutes,
        ))
    patterns.sort(key=lambda p: (p.route_id, p.direction_id, p.id))

    starts = [r["start_date"] for r in cal_rows if r.get("start_date")]
    ends = [r["end_date"] for r in cal_rows if r.get("end_date")]
    return Feed(key=key, stops=stops, patterns=patterns,
                valid_from=_date(min(starts)) if starts else "", valid_to=_date(max(ends)) if ends else "")
