import zlib
import land


def test_houses_round_trip():
    v = [(-1200, 340, 17), (5, -8000, 179)]
    assert land.read_houses(land.pack_houses(v)) == v


def test_coast_keeps_sea_and_land():
    """浦戸湾の中は海、高知駅は陸"""
    c = land.coast()
    assert land.inside(c, *land.net.xy(133.5437, 33.5672))
    assert not land.inside(c, *land.net.xy(133.5625, 33.5250))
    assert not land.inside(c, *land.net.xy(133.5900, 33.4800))
