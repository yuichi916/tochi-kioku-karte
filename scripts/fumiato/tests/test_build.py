import build


def test_when_says_weekday_and_holiday_records():
    """平日のダイヤと土日祝のダイヤで、別の日の記録を使う。どちらも書く"""
    assert build.when({"days": ["2026-12-21"], "h": {"days": ["2026-12-20"]}}) == "平日は12月21日（月）、土日祝は12月20日（日）"


def test_when_is_one_day_if_both_use_the_same_record():
    assert build.when({"days": ["2026-12-20"], "h": {"days": ["2026-12-20"]}}) == "12月20日（日）"


def test_when_shortens_many_days():
    T = {"days": ["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25"], "h": {"days": ["2026-12-20", "2026-12-27"]}}
    assert build.when(T) == "平日は12月21日から12月25日までの5日、土日祝は12月20日（日）・12月27日（日）"


def test_note_tells_borrowing_only_while_weekday_record_is_missing():
    assert "ためしの数字" in build.days_note({"days": ["2026-12-20"], "h": {"days": ["2026-12-20"]}})
    assert "ためし" not in build.days_note({"days": ["2026-12-21"], "h": {"days": ["2026-12-20"]}})
