from arrival import ARRIVAL_MIN, arrival_for, ARRIVAL_SOURCE


def test_table_has_19_kochi_municipalities():
    assert len(ARRIVAL_MIN) == 19


def test_values_from_national_table():
    assert ARRIVAL_MIN["高知市"] == 10
    assert ARRIVAL_MIN["室戸市"] == 3
    assert ARRIVAL_MIN["安芸郡東洋町"] == 3
    assert ARRIVAL_MIN["高岡郡中土佐町"] == 9
    assert ARRIVAL_MIN["幡多郡黒潮町"] == 7


def test_inland_or_unknown_is_none():
    assert arrival_for("香美市") is None
    assert arrival_for(None) is None


def test_source_names_the_committee():
    assert "南海トラフの巨大地震モデル・被害想定手法検討会" in ARRIVAL_SOURCE
