from roads_fetch import inundated_pieces


def test_pieces_group_consecutive_true():
    pts = [(0, 0), (1, 0), (2, 0), (3, 0), (4, 0), (5, 0)]
    mask = [False, True, True, False, True, True]
    assert inundated_pieces(pts, mask) == [[(1, 0), (2, 0)], [(4, 0), (5, 0)]]


def test_single_point_piece_is_kept_as_two_points():
    assert inundated_pieces([(0, 0), (1, 0)], [True, False]) == [[(0, 0), (0, 0)]]
