import json

import networkx as nx

from build import build, make_is_outside
from fixtures import DEEP, _TO_LL, ORIGIN, make_gtfs_zip, make_inundation_shp, make_muni_shp


def _ll(dx, dy):
    lon, lat = _TO_LL.transform(ORIGIN[0] + dx, ORIGIN[1] + dy)
    return [lon, lat]


def _fc(features):
    return json.dumps({"type": "FeatureCollection", "features": features})


def run_build_on_fixtures(tmp_path):
    raw = tmp_path / "raw"
    (raw / "gtfs").mkdir(parents=True)
    make_gtfs_zip(raw / "gtfs" / "bus.zip")
    for sub in ("A40", "N03"):
        (raw / "ksj" / sub).mkdir(parents=True)
    # 停留所 A〜C の道（東西）を南北 50m ずつ覆う浸水。A は高知市、x>=50 は東洋町
    make_inundation_shp(raw / "ksj" / "A40", squares=((-50, -50, 400, 50, DEEP),))
    make_muni_shp(raw / "ksj" / "N03")
    road = raw / "tiles" / "experimental_rdcl" / "16" / "1" / "1.geojson"
    road.parent.mkdir(parents=True)
    ew = [_ll(x, 0) for x in range(-100, 801, 50)]
    ns = [_ll(0, y) for y in range(-100, 601, 50)]
    road.write_text(_fc([{"type": "Feature", "geometry": {"type": "LineString", "coordinates": c},
                          "properties": {"rdCtg": "市区町村道等", "motorway": 0}} for c in (ew, ns)]), encoding="utf-8")
    shel = raw / "tiles" / "skhb05" / "10" / "1" / "1.geojson"
    shel.parent.mkdir(parents=True)
    shel.write_text(_fc([{"type": "Feature", "geometry": {"type": "Point", "coordinates": _ll(200, 5)},
                          "properties": {"name": "津波避難ビル", "address": "高知県高知市"}}]), encoding="utf-8")
    out = tmp_path / "out"
    build(raw, out)
    return out


def test_build_writes_all_files(tmp_path):
    out = run_build_on_fixtures(tmp_path)
    idx = json.loads((out / "index.json").read_text(encoding="utf-8"))
    assert len(idx["patterns"]) == 3
    for p in idx["patterns"]:
        seg0 = json.loads((out / "p" / f"{p['id']}.json").read_text(encoding="utf-8"))["segments"][0]
        assert {"i", "from", "to", "depth", "arrival_min", "cands", "line"} <= seg0.keys()
    assert (out / "stops.json").exists() and (out / "trips.json").exists()
    assert (out / "overview.json").exists()


def test_no_raw_hazard_attributes_leak(tmp_path):
    out = run_build_on_fixtures(tmp_path)
    blob = "".join(f.read_text(encoding="utf-8") for f in out.rglob("*.json"))
    assert "A40_" not in blob and "N03_" not in blob


def test_meta_names_sources_and_versions(tmp_path):
    meta = json.loads((run_build_on_fixtures(tmp_path) / "meta.json").read_text(encoding="utf-8"))
    names = " ".join(s["name"] for s in meta["sources"])
    assert "GTFS" in names and "A40" in names and "N03" in names
    assert meta["arrival"]["values"]["高知市"] == 10


def test_brief_and_stops_index(tmp_path):
    out = run_build_on_fixtures(tmp_path)
    idx = json.loads((out / "index.json").read_text(encoding="utf-8"))
    p = next(p for p in idx["patterns"] if p["headsign"] == "C行き")
    assert p["trips_per_day"] == {"weekday": 2, "saturday": 1, "holiday": 0}
    assert len(p["brief"]) == p["n_segments"] == 2
    arrival, dists, run_min, wet = p["brief"][0]
    assert arrival in (3, 10) and dists and dists == sorted(dists) and run_min == 3.0 and wet == 1
    assert p["min_arrival_min"] == 3 and p["inundated_m"] > 0
    assert idx["riders"] == {"bus": None, "tram": None}
    stops = json.loads((out / "stops.json").read_text(encoding="utf-8"))
    assert {"p": p["id"], "seg": 0} in stops["A"]["at"]
    assert {"p": p["id"], "seg": 1} in stops["C"]["at"]  # 終点は直前の区間
    trips = json.loads((out / "trips.json").read_text(encoding="utf-8"))
    assert trips["t1"] == trips["t3"] == p["id"]


def test_stop_sheets_are_measured_from_the_stop(tmp_path):
    # 停留所の掲示は、停留所そのものの位置から逃げる先を探し、方角もそこから測る
    stops = json.loads((run_build_on_fixtures(tmp_path) / "stops.json").read_text(encoding="utf-8"))
    a = stops["A"]["sheet"]
    assert a["depth"] == DEEP and a["arrival_min"] == 10
    # A からは北の (0,100) と西の (-100,0) が同じ 100m。区間 A→B の一番厳しい点から測ると、もっと遠い
    assert a["cands"][0]["kind"] == "outside" and a["cands"][0]["bearing"] in ("北", "西") and 95 <= a["cands"][0]["dist_m"] <= 105
    # C は浸水の外だが、入ってくる区間が浸水する。C のすぐ近くの「外」を出す
    c = stops["C"]["sheet"]
    assert c["depth"] is None and c["cands"][0]["kind"] == "outside" and c["cands"][0]["dist_m"] < 60
    assert "sheet" not in stops["E"]  # まわりに浸水する区間がない


def test_outside_check_skips_bridges_and_enclosed_strips():
    g = nx.Graph()
    g.add_edge((0.0, 0.0), (10.0, 0.0), weight=10.0, structure=False)
    g.add_edge((10.0, 0.0), (20.0, 0.0), weight=10.0, structure=True)
    g.add_edge((100.0, 0.0), (110.0, 0.0), weight=10.0, structure=False)

    class Inu:
        def surrounded(self, x, y):
            return x >= 100

    ok = make_is_outside(g, {(0.0, 0.0), (20.0, 0.0), (100.0, 0.0)}, Inu())
    assert ok((0.0, 0.0))
    assert not ok((20.0, 0.0))    # 橋の上だけの点
    assert not ok((100.0, 0.0))   # まわりを浸水に囲まれた細い帯
    assert not ok((10.0, 0.0))    # そもそも浸水域の近く
