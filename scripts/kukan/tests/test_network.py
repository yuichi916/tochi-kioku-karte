import json

import networkx as nx

from network import Shelter, candidates, bearing_label, build_graph, load_shelters, Snapper


def line_graph():
    g = nx.Graph()
    for i in range(5):
        g.add_edge((i * 100.0, 0.0), ((i + 1) * 100.0, 0.0), weight=100.0)
    return g


def test_candidates_order_and_kinds():
    g = line_graph()
    sh = {(300.0, 0.0): [Shelter("s0001", "中学校", "", 300.0, 0.0)]}
    out = candidates(g, (0.0, 0.0), 10.0, sh, lambda n: n[0] >= 500)
    assert [(c.kind, round(c.dist_m)) for c in out] == [("shelter", 310), ("outside", 510)]


def test_cutoff_gives_empty():
    g = line_graph()
    assert candidates(g, (0.0, 0.0), 0.0, {}, lambda n: n[0] >= 500, cutoff_m=250) == []


def test_only_one_outside_candidate():
    g = line_graph()
    out = candidates(g, (0.0, 0.0), 0.0, {}, lambda n: n[0] >= 200)
    assert [c.kind for c in out] == ["outside"]


def test_bearing_label():
    assert bearing_label((0, 0), (0, 100)) == "北"
    assert bearing_label((0, 0), (100, -100)) == "南東"


def _line_feature(coords, rdctg="市区町村道等", motorway=0):
    return {"type": "Feature", "geometry": {"type": "LineString", "coordinates": coords},
            "properties": {"rdCtg": rdctg, "motorway": motorway}}


def test_build_graph_joins_tiles_and_skips_expressway(tmp_path):
    # 2つのタイルに切れた1本の道と、高速道路
    a = tmp_path / "a.geojson"
    b = tmp_path / "b.geojson"
    a.write_text(json.dumps({"type": "FeatureCollection", "features": [
        _line_feature([[133.5300, 33.5600], [133.5310, 33.5600]]),
        _line_feature([[133.5300, 33.5610], [133.5310, 33.5610]], rdctg="高速自動車国道等")]}), encoding="utf-8")
    b.write_text(json.dumps({"type": "FeatureCollection", "features": [
        _line_feature([[133.5310, 33.5600], [133.5320, 33.5600]])]}), encoding="utf-8")
    g = build_graph([str(a), str(b)])
    assert nx.number_connected_components(g) == 1 and g.number_of_nodes() == 3


def test_shelters_deduplicated(tmp_path):
    f = {"type": "Feature", "geometry": {"type": "Point", "coordinates": [133.53, 33.56]},
         "properties": {"name": "中学校", "address": "高知市"}}
    for n in ("a", "b"):
        (tmp_path / f"{n}.geojson").write_text(json.dumps({"type": "FeatureCollection", "features": [f]}), encoding="utf-8")
    sh = load_shelters([str(tmp_path / "a.geojson"), str(tmp_path / "b.geojson")])
    assert len(sh) == 1 and sh[0].id == "s0001" and sh[0].name == "中学校"


def test_snapper_nearest():
    g = line_graph()
    node, d = Snapper(g).nearest(130.0, 40.0)
    assert node == (100.0, 0.0) and round(d) == 50


def test_shelter_snap_distance_is_added():
    # 避難場所は道から少し離れている。道の節点からその建物までの分も道のりに足す
    g = line_graph()
    sh = {(300.0, 0.0): [Shelter("s0001", "中学校", "", 300.0, 40.0, snap_m=40.0)]}
    out = candidates(g, (0.0, 0.0), 0.0, sh, lambda n: False)
    assert round(out[0].dist_m) == 340
