import json

from overview import build_overview, main

STOPS = {f"S{i}": {"name": f"停留所{i}", "lon": 133.5 + i * 0.001, "lat": 33.5, "at": []} for i in range(3)}


def pattern_doc(pid, stop_ids, lines, route_id="R"):
    return {
        "id": pid, "route_id": route_id,
        "stops": [{"id": s, "name": STOPS[s]["name"]} for s in stop_ids],
        "segments": [{"i": k, "from": stop_ids[k], "to": stop_ids[k + 1], "line": line} for k, line in enumerate(lines)],
    }


def test_same_segment_in_two_patterns_is_drawn_once():
    a = pattern_doc("p1", ["S0", "S1", "S2"], [[[133.5, 33.5], [133.501, 33.5]], [[133.501, 33.5], [133.502, 33.5]]])
    b = pattern_doc("p2", ["S0", "S1"], [[[133.5, 33.5], [133.501, 33.5]]])
    ov = build_overview([a, b], STOPS)
    first = [s for s in ov["segments"] if s["from"] == "S0" and s["to"] == "S1"]
    assert len(first) == 1 and first[0]["refs"] == [["p1", 0], ["p2", 0]]
    assert len(ov["segments"]) == 2


def test_same_stops_but_different_line_stay_apart():
    a = pattern_doc("p1", ["S0", "S1"], [[[133.5, 33.5], [133.501, 33.5]]])
    b = pattern_doc("p2", ["S0", "S1"], [[[133.5, 33.5], [133.5005, 33.501], [133.501, 33.5]]])
    assert len(build_overview([a, b], STOPS)["segments"]) == 2


def test_coordinates_are_rounded_to_five_places():
    a = pattern_doc("p1", ["S0", "S1"], [[[133.1234567, 33.7654321], [133.2, 33.8]]])
    assert build_overview([a], STOPS)["segments"][0]["line"][0] == [133.12346, 33.76543]


def test_pattern_info_names_first_and_last_stop():
    a = pattern_doc("p1", ["S0", "S1", "S0"], [[[133.5, 33.5], [133.501, 33.5]], [[133.501, 33.5], [133.5, 33.5]]],
                    route_id="東西線上り_A")
    assert build_overview([a], STOPS)["patterns"]["p1"] == {"route_id": "東西線上り_A", "first": "停留所0", "last": "停留所0"}


def test_stops_keep_only_name_and_place():
    ov = build_overview([], {"S9": {"name": "九", "lon": 133.123456, "lat": 33.654321, "at": [], "sheet": {}}})
    assert ov["stops"] == {"S9": {"name": "九", "lon": 133.12346, "lat": 33.65432}}


def test_main_writes_overview_next_to_patterns(tmp_path):
    (tmp_path / "p").mkdir()
    doc = pattern_doc("p1", ["S0", "S1"], [[[133.5, 33.5], [133.501, 33.5]]])
    (tmp_path / "p" / "p1.json").write_text(json.dumps(doc, ensure_ascii=False), encoding="utf-8")
    (tmp_path / "stops.json").write_text(json.dumps(STOPS, ensure_ascii=False), encoding="utf-8")
    main([str(tmp_path)])
    ov = json.loads((tmp_path / "overview.json").read_text(encoding="utf-8"))
    assert len(ov["segments"]) == 1 and ov["segments"][0]["refs"] == [["p1", 0]]
    assert set(ov["stops"]) == {"S0", "S1", "S2"}
