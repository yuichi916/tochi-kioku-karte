from types import SimpleNamespace

from links import DAYS_PER_YEAR, annual_trips, operator_rows


def _csv(path, header, rows):
    path.write_text("\ufeff" + "\n".join(",".join(r) for r in [header] + rows) + "\n", encoding="utf-8")
    return str(path)


def test_operator_rows_found_by_name(tmp_path):
    p = _csv(tmp_path / "a.csv", ["FISCAL_YEAR", "OPERATOR_NAME", "PASSENGERS"],
             [["令和5年", "とさでん交通株式会社", "100"], ["令和5年", "架空バス", "5"]])
    rows = operator_rows(p, "とさでん交通")
    assert len(rows) == 1 and rows[0]["PASSENGERS"] == "100"


def test_anonymized_links_has_no_rows(tmp_path):
    # 本物の LINKS（2025年度）は事業者が番号で伏せられている
    p = _csv(tmp_path / "b.csv", ["STATUS_DATE_FISCAL_YEAR", "BUSINESS_INFO_OPERATOR_ID"], [["令和5年", "9000001"]])
    assert operator_rows(p, "とさでん交通") == []


def test_annual_trips():
    p = SimpleNamespace(trips_per_day={"weekday": 10, "saturday": 4, "holiday": 2})
    assert annual_trips([p]) == 10 * DAYS_PER_YEAR["weekday"] + 4 * DAYS_PER_YEAR["saturday"] + 2 * DAYS_PER_YEAR["holiday"]
