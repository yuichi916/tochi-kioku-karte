from sample import densify, stop_chainages, segment_of, to_xy, to_lonlat


def test_densify_straight_line():
    pts = densify([(0, 0), (100, 0)], 25)
    assert [round(p[2]) for p in pts] == [0, 25, 50, 75, 100]


def test_stop_chainages_monotonic_on_loop():
    # 四角く一周して始点に戻る線。始点と終点の停留所が同じ場所
    line = [(0, 0), (100, 0), (100, 100), (0, 100), (0, 0)]
    ch = stop_chainages(line, [(0, 0), (100, 50), (0, 0)])
    assert ch == sorted(ch) and ch[0] == 0 and abs(ch[2] - 400) < 1


def test_segment_of():
    assert segment_of([0, 100, 250], 50) == 0
    assert segment_of([0, 100, 250], 100) == 1
    assert segment_of([0, 100, 250], 250) == 1


def test_projection_round_trip():
    ll = [(133.5311, 33.5597)]
    back = to_lonlat(to_xy(ll))
    assert abs(back[0][0] - 133.5311) < 1e-7 and abs(back[0][1] - 33.5597) < 1e-7
