from fetch_raw import tile_xy, tiles_for_bbox, tiles_along


def test_tile_xy_kochi_city():
    assert tile_xy(133.5311, 33.5597, 16) == (57076, 26276)
    assert tile_xy(133.5311, 33.5597, 10) == (891, 410)


def test_bbox_covers_corners():
    tiles = tiles_for_bbox((133.50, 33.50, 133.56, 33.57), 16)
    assert tile_xy(133.50, 33.57, 16) in tiles and tile_xy(133.56, 33.50, 16) in tiles


def test_tiles_along_includes_buffer():
    line = [[(133.5311, 33.5597), (133.5400, 33.5597)]]
    t0 = tiles_along(line, 0, 16)
    t1 = tiles_along(line, 1500, 16)
    assert t0 <= t1 and len(t1) > len(t0)
