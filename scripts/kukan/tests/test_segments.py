from types import SimpleNamespace

from fixtures import ORIGIN, xy
from gtfs import Pattern, Stop
from network import Candidate
from sample import to_lonlat
from segments import Ctx, build_pattern

XS = [0, 150, 200, 300]  # 停留所の位置（原点から東へ m）


def straight_pattern():
    ll = to_lonlat([xy(x, 0) for x in XS])
    return Pattern(id="bus-test", feed="bus", route_id="R", route_name="一号線", direction_id=0, headsign="行き先",
                   stop_ids=[f"S{i}" for i in range(len(XS))], shape=ll, shape_is_estimated=False,
                   trip_ids=["t"], trips_per_day={"weekday": 1, "saturday": 0, "holiday": 0},
                   seg_minutes=[2.0, 1.0, 2.0])


STOPS = {f"S{i}": Stop(f"S{i}", f"停留所{i}", lon, lat)
         for i, (lon, lat) in enumerate(to_lonlat([xy(x, 0) for x in XS]))}


def fake_ctx(no_cand_x=None):
    def dx(x):
        return x - ORIGIN[0]

    inundation = SimpleNamespace(depth_at=lambda x, y: "D" if dx(x) < 200 - 1e-6 else None)
    munis = SimpleNamespace(key_at=lambda x, y: "高知市" if dx(x) < 100 else "安芸郡東洋町")

    def find_cands(x, y, heading=None):
        if no_cand_x is not None and abs(dx(x) - no_cand_x) < 1:
            return []
        return [Candidate("shelter", "s0001", "中学校", dx(x) + 100.0, x, y + 100.0)]

    return Ctx(inundation=inundation, munis=munis, find_cands=find_cands)


def test_dry_segment_has_nulls():
    seg = build_pattern(straight_pattern(), STOPS, fake_ctx())["segments"][-1]  # x>=200 の区間
    assert seg["depth"] is None and seg["arrival_min"] is None and seg["cands"] == [] and seg["worst"] is None


def test_worst_point_uses_each_points_own_arrival():
    # 区間 0 は x=0〜150 で市町村の境（x=100）をまたぐ。東洋町側の点が悪くなる
    seg = build_pattern(straight_pattern(), STOPS, fake_ctx())["segments"][0]
    assert seg["muni"] == "安芸郡東洋町" and seg["arrival_min"] == 3
    assert seg["cands"][0]["bearing"] == "北" and seg["cands"][0]["dist_m"] >= 200


def test_inundated_point_without_candidate_is_worst():
    seg = build_pattern(straight_pattern(), STOPS, fake_ctx(no_cand_x=50))["segments"][0]
    assert seg["cands"] == [] and seg["depth"] is not None


def test_line_is_lonlat_with_6_decimals():
    seg = build_pattern(straight_pattern(), STOPS, fake_ctx())["segments"][0]
    lon, lat = seg["line"][0]
    assert 133 < lon < 134 and 33 < lat < 34 and lon == round(lon, 6)


def test_lengths_and_run_minutes():
    segs = build_pattern(straight_pattern(), STOPS, fake_ctx())["segments"]
    assert [round(s["len_m"]) for s in segs] == [150, 50, 100]
    assert [s["run_min"] for s in segs] == [2.0, 1.0, 2.0]
    assert segs[2]["inundated_m"] == 0 and segs[0]["inundated_m"] > 0
