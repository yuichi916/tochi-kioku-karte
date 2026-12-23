import json, math
import pytest
import net, roads


def tile(tmp_path, lines, name="a.geojson", **prop):
    f = tmp_path / name
    back = lambda x, y: [133.5 + x / net.KX, 33.55 + y / net.KY]
    f.write_text(json.dumps({"features": [{"geometry": {"type": "LineString", "coordinates": [back(*p) for p in L]}, "properties": {"rdCtg": "市区町村道等", "motorway": 9, **prop}} for L in lines]}), encoding="utf-8")
    return str(f)


def dist(g, a, b):
    import networkx as nx
    G = nx.Graph()
    for u, v, L, _ in g["edges"]:
        if not G.has_edge(u, v) or G[u][v]["w"] > L:
            G.add_edge(u, v, w=L)
    at = lambda p: min(range(len(g["nodes"])), key=lambda i: math.dist(g["nodes"][i], p))
    return nx.dijkstra_path_length(G, at(a), at(b), weight="w")


def test_chain_is_merged_and_length_is_kept(tmp_path):
    f = tile(tmp_path, [[(0, 0), (100, 0)], [(100, 0), (100, 100)], [(100, 100), (300, 100)], [(100, 100), (100, 400)], [(0, 0), (0, -200)], [(0, 0), (-200, 0)]])
    g = roads.build([f], [])
    assert len(g["nodes"]) == 6  # 曲がり角の (100,0) だけが消える
    assert dist(g, (0, 0), (300, 100)) == pytest.approx(400, abs=2)


def test_short_stub_is_dropped_but_long_dead_end_stays(tmp_path):
    f = tile(tmp_path, [[(0, 0), (100, 0)], [(100, 0), (150, 0)], [(150, 0), (200, 0)], [(100, 0), (100, 12)], [(150, 0), (150, 90)], [(0, 0), (0, 90)], [(0, 0), (0, -90)]])
    ys = [p for p in roads.build([f], [])["nodes"]]
    assert (100, 12) not in ys and (150, 90) in ys


def test_expressway_is_not_walkable(tmp_path):
    a = tile(tmp_path, [[(0, 0), (200, 0)]])
    b = tile(tmp_path, [[(200, 0), (900, 0)]], "b.geojson", motorway=1)
    assert max(p[0] for p in roads.build([a, b], [])["nodes"]) == 200


def test_stop_is_joined_in_the_middle_of_a_road(tmp_path):
    f = tile(tmp_path, [[(0, 0), (1000, 0)]])
    g = roads.build([f], [(300, 20), (700, -10), (500, 4000)])
    n = g["stops"]
    assert g["nodes"][n[0]] == (300, 0) and g["nodes"][n[1]] == (700, 0) and n[2] == -1
    assert dist(g, (300, 0), (700, 0)) == pytest.approx(400, abs=2)


def test_round_trip_of_bytes(tmp_path):
    f = tile(tmp_path, [[(0, 0), (50, 30), (100, 0)], [(100, 0), (900, 0)], [(100, 0), (100, 500)]])
    g = roads.build([f], [(500, 0)])
    assert roads.unpack(roads.pack(g)) == g


def test_real_town():
    """本物：停留所の98%以上が、一番大きなつながりの道に乗る（道のデータがある範囲で）"""
    g = roads.real()
    P = [(x, y) for x, y in roads.stop_points() if roads.BOX[0] < x < roads.BOX[2] and roads.BOX[1] < y < roads.BOX[3]]
    inside = [i for i, p in enumerate(roads.stop_points()) if p in set(P)]
    assert sum(g["stops"][i] >= 0 for i in inside) / len(inside) > .98
    assert len(g["nodes"]) < 65000
