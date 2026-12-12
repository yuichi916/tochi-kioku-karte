from fixtures import make_gtfs_zip
from gtfs import load_feed


def test_patterns_grouped_by_stop_sequence(tmp_path):
    feed = load_feed(make_gtfs_zip(tmp_path / "f.zip"), "bus")
    r1 = [p for p in feed.patterns if p.route_id == "R1"]
    assert len(r1) == 2 and {p.direction_id for p in r1} == {0, 1}


def test_trips_per_day_counts_calendar(tmp_path):
    feed = load_feed(make_gtfs_zip(tmp_path / "f.zip"), "bus")
    out = next(p for p in feed.patterns if p.route_id == "R1" and p.direction_id == 0)
    assert out.trips_per_day == {"weekday": 2, "saturday": 1, "holiday": 0}


def test_seg_minutes_from_stop_times(tmp_path):
    # R1 往路のまん中の便（08:00 発）は 0分・3分・8分 に出る
    feed = load_feed(make_gtfs_zip(tmp_path / "f.zip"), "bus")
    out = next(p for p in feed.patterns if p.route_id == "R1" and p.direction_id == 0)
    assert out.seg_minutes == [3.0, 5.0]


def test_missing_shape_falls_back_to_stops(tmp_path):
    feed = load_feed(make_gtfs_zip(tmp_path / "f.zip"), "bus")
    r2 = next(p for p in feed.patterns if p.route_id == "R2")
    assert r2.shape_is_estimated and len(r2.shape) == len(r2.stop_ids)
    assert r2.direction_id == 0  # 空の direction_id は 0


def test_pattern_id_is_stable(tmp_path):
    a = load_feed(make_gtfs_zip(tmp_path / "a.zip"), "bus")
    b = load_feed(make_gtfs_zip(tmp_path / "b.zip"), "bus")
    assert [p.id for p in a.patterns] == [p.id for p in b.patterns]
    assert all(p.id.startswith("bus-") for p in a.patterns)


def test_validity_dates(tmp_path):
    feed = load_feed(make_gtfs_zip(tmp_path / "f.zip"), "bus")
    assert (feed.valid_from, feed.valid_to) == ("2026-12-01", "2027-09-30")
