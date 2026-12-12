import json

import networkx as nx

from network import Shelter, candidates, bearing_label, build_graph, load_shelters, on_structure_only, Snapper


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


def _line_feature(coords, rdctg="市区町村道等", motorway=0, state="通常部", lv=0):
    return {"type": "Feature", "geometry": {"type": "LineString", "coordinates": coords},
            "properties": {"rdCtg": rdctg, "motorway": motorway, "state": state, "lvOrder": lv}}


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


def test_snapper_nearest_edge():
    # 点は道の線の上へ寄せる。線の両端までの道のりと、線までの距離を返す
    u, v, du, dv, off = Snapper(line_graph()).nearest_edge(130.0, 40.0)
    assert {u, v} == {(100.0, 0.0), (200.0, 0.0)}
    assert round(du if u == (100.0, 0.0) else dv) == 30 and round(dv if u == (100.0, 0.0) else du) == 70
    assert round(off) == 40


def test_candidates_from_two_ends_of_an_edge():
    # 線の途中から歩き出す：両端までの分を足して、近い方から広げる
    g = line_graph()
    sh = {(0.0, 0.0): [Shelter("s0001", "中学校", "", 0.0, 0.0)]}
    out = candidates(g, {(100.0, 0.0): 30.0, (200.0, 0.0): 70.0}, 0.0, sh, lambda n: n[0] >= 500)
    assert [(c.kind, round(c.dist_m)) for c in out] == [("shelter", 130), ("outside", 370)]


def test_finder_starts_on_the_road_the_point_is_on():
    # 線路を越える高架の道（途中に点がない長い線）の上の点。すぐ横の地面の道の点に寄せると遠回りになる
    from segments import make_finder
    g = nx.Graph()
    g.add_edge((0.0, 0.0), (300.0, 0.0), weight=300.0)          # 高架（両端だけ）
    g.add_edge((150.0, 12.0), (150.0, 400.0), weight=388.0)     # 下の地面の道
    g.add_edge((150.0, 400.0), (0.0, 400.0), weight=150.0)
    g.add_edge((0.0, 400.0), (0.0, 0.0), weight=400.0)
    find = make_finder(g, Snapper(g), {}, lambda n: n == (300.0, 0.0))
    out = find(150.0, 2.0)
    assert out[0].kind == "outside" and round(out[0].dist_m) == 152


def test_finder_ignores_a_road_crossing_overhead():
    # バスは地面の道（東西）を走る。真上を南北の高架が横切る。近い線でも、向きのそろわない頭上の高架には寄せない
    from segments import make_finder
    g = nx.Graph()
    for a, b in [((0.0, 0.0), (100.0, 0.0)), ((100.0, 0.0), (200.0, 0.0)), ((200.0, 0.0), (300.0, 0.0))]:
        g.add_edge(a, b, weight=100.0)
    g.add_edge((100.0, -150.0), (100.0, 150.0), weight=300.0)   # 高架（両端だけ）
    g.add_edge((100.0, 150.0), (300.0, 0.0), weight=1000.0)
    find = make_finder(g, Snapper(g), {}, lambda n: n == (300.0, 0.0))
    out = find(100.5, 1.5, heading=(1.0, 0.0))
    assert round(out[0].dist_m) == 201


def test_finder_without_heading_uses_nearest_line():
    from segments import make_finder
    g = line_graph()
    find = make_finder(g, Snapper(g), {}, lambda n: n == (500.0, 0.0))
    assert round(find(130.0, 40.0)[0].dist_m) == 410


def test_snap_prefers_the_near_road_over_a_slightly_better_aligned_side_road():
    # 点はバスの道の上。7m 横に、向きが少しだけよくそろった脇の道（駐車場へ入る道など）。近いバスの道を選ぶ
    g = nx.Graph()
    g.add_edge((0.0, 0.0), (100.0, 64.6), weight=119.0)          # バスの道（向きのそろい 0.84）
    g.add_edge((0.0, 23.1), (100.0, 56.1), weight=105.3)         # 脇の道（向きのそろい 0.95、点から約 7m）
    u, v, du, dv, off = Snapper(g).nearest_edge(50.0, 32.3, heading=(1.0, 0.0))
    assert {u, v} == {(0.0, 0.0), (100.0, 64.6)}


def test_outside_candidates_carry_their_place():
    # 浸水想定区域の外は場所ごとに別の id（同じ id だと、紙の上で違う場所がひとまとめになる）
    g = line_graph()
    a = candidates(g, (0.0, 0.0), 0.0, {}, lambda n: n[0] >= 200)[0]
    b = candidates(g, (500.0, 0.0), 0.0, {}, lambda n: n[0] <= 300)[0]
    assert a.kind == b.kind == "outside" and a.id != b.id
    assert a.id == candidates(g, (100.0, 0.0), 0.0, {}, lambda n: n[0] >= 200)[0].id


def test_bridge_only_nodes_are_known(tmp_path):
    f = tmp_path / "b.geojson"
    f.write_text(json.dumps({"type": "FeatureCollection", "features": [
        _line_feature([[133.530, 33.56], [133.531, 33.56]]),
        _line_feature([[133.531, 33.56], [133.532, 33.56], [133.533, 33.56]], state="橋・高架")]}), encoding="utf-8")
    g = build_graph([str(f)])
    w, foot, mid, far = sorted(g.nodes)
    assert not on_structure_only(g, w) and not on_structure_only(g, foot)   # 地面の道・橋のたもと
    assert on_structure_only(g, mid) and on_structure_only(g, far)          # 橋の上だけ
