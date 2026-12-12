from fixtures import make_inundation_shp, make_muni_shp, xy, SHALLOW, DEEP
from hazard import Inundation, Municipalities, DEPTH_FIELD, DEPTH_ORDER, depth_rank


def test_depth_order_is_shallow_to_deep():
    assert DEPTH_ORDER[0] == SHALLOW and DEPTH_ORDER[-1].startswith("20m")
    assert depth_rank(SHALLOW) < depth_rank(DEEP)


def test_depth_takes_deepest_overlap(tmp_path):
    inu = Inundation(make_inundation_shp(tmp_path), depth_field=DEPTH_FIELD)
    assert inu.depth_at(*xy(25, 25)) == SHALLOW
    assert inu.depth_at(*xy(75, 25)) == DEEP
    assert inu.depth_at(*xy(500, 500)) is None


def test_covers(tmp_path):
    inu = Inundation(make_inundation_shp(tmp_path), depth_field=DEPTH_FIELD)
    assert inu.covers(*xy(10, 10)) and not inu.covers(*xy(500, 500))


def test_bbox_lonlat(tmp_path):
    w, s, e, n = Inundation(make_inundation_shp(tmp_path), depth_field=DEPTH_FIELD).bbox_lonlat()
    assert 133.52 < w < e < 133.54 and 33.55 < s < n < 33.57


def test_municipality_key(tmp_path):
    m = Municipalities(make_muni_shp(tmp_path))
    assert m.key_at(*xy(25, 25)) == "高知市"
    assert m.key_at(*xy(75, 25)) == "安芸郡東洋町"
    assert m.key_at(*xy(5000, 5000)) is None


def test_a_narrow_dry_strip_between_inundation_is_surrounded(tmp_path):
    # 川筋：南北を浸水に挟まれた幅 60m の乾いた帯。A40 は川の水面に面を描かないので、ここを「外」にしない
    sq = ((-1000, 30, 1000, 1000, SHALLOW), (-1000, -1000, 1000, -30, SHALLOW))
    inu = Inundation(make_inundation_shp(tmp_path, squares=sq), depth_field=DEPTH_FIELD)
    assert inu.surrounded(*xy(0, 0))


def test_the_edge_of_dry_land_is_not_surrounded(tmp_path):
    inu = Inundation(make_inundation_shp(tmp_path, squares=((-1000, -1000, 1000, -30, SHALLOW),)), depth_field=DEPTH_FIELD)
    assert not inu.surrounded(*xy(0, 0))
