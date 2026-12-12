"""テスト用の小さな GTFS を作る。座標は高知市の中心あたり。"""
import zipfile
from pathlib import Path

STOPS = [
    ("A", "停留所A", 33.5600, 133.5300),
    ("B", "停留所B", 33.5600, 133.5320),
    ("C", "停留所C", 33.5600, 133.5350),
    ("D", "停留所D", 33.5620, 133.5300),
    ("E", "停留所E", 33.5640, 133.5300),
]


def _csv(rows):
    return "\n".join(",".join(str(c) for c in r) for r in rows) + "\n"


def make_gtfs_zip(path, with_shapes=True):
    path = Path(path)
    files = {
        "stops.txt": _csv([("stop_id", "stop_name", "stop_lat", "stop_lon")] + STOPS),
        "routes.txt": _csv([("route_id", "route_short_name", "route_long_name", "route_type"),
                            ("R1", "", "一号線", 3), ("R2", "", "二号線", 3)]),
        "calendar.txt": _csv([("service_id", "monday", "tuesday", "wednesday", "thursday", "friday",
                               "saturday", "sunday", "start_date", "end_date"),
                              ("平日", 1, 1, 1, 1, 1, 0, 0, 20261201, 20270930),
                              ("土曜", 0, 0, 0, 0, 0, 1, 0, 20261201, 20270930)]),
        "trips.txt": _csv([("route_id", "service_id", "trip_id", "trip_headsign", "direction_id", "shape_id"),
                           ("R1", "平日", "t1", "C行き", 0, "S1"),
                           ("R1", "平日", "t2", "C行き", 0, "S1"),
                           ("R1", "土曜", "t3", "C行き", 0, "S1"),
                           ("R1", "平日", "t4", "A行き", 1, "S2"),
                           ("R2", "平日", "t5", "E行き", "", "")]),
        "stop_times.txt": _csv([("trip_id", "arrival_time", "departure_time", "stop_id", "stop_sequence"),
                                ("t1", "07:00:00", "07:00:00", "A", 1), ("t1", "07:03:00", "07:03:00", "B", 2),
                                ("t1", "07:08:00", "07:08:00", "C", 3),
                                ("t2", "08:00:00", "08:00:00", "A", 1), ("t2", "08:03:00", "08:03:00", "B", 2),
                                ("t2", "08:08:00", "08:08:00", "C", 3),
                                ("t3", "09:00:00", "09:00:00", "A", 1), ("t3", "09:04:00", "09:04:00", "B", 2),
                                ("t3", "09:10:00", "09:10:00", "C", 3),
                                ("t4", "10:00:00", "10:00:00", "C", 1), ("t4", "10:05:00", "10:05:00", "B", 2),
                                ("t4", "10:08:00", "10:08:00", "A", 3),
                                ("t5", "11:00:00", "11:00:00", "A", 1), ("t5", "11:02:00", "11:02:00", "D", 2),
                                ("t5", "11:05:00", "11:05:00", "E", 3)]),
    }
    if with_shapes:
        files["shapes.txt"] = _csv([("shape_id", "shape_pt_lat", "shape_pt_lon", "shape_pt_sequence"),
                                    ("S1", 33.5600, 133.5300, 1), ("S1", 33.5600, 133.5325, 2),
                                    ("S1", 33.5600, 133.5350, 3),
                                    ("S2", 33.5600, 133.5350, 1), ("S2", 33.5600, 133.5300, 2)])
    with zipfile.ZipFile(path, "w") as z:
        for name, text in files.items():
            z.writestr(name, "\ufeff" + text)
    return str(path)
