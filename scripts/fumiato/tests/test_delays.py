import zipfile
import delays


def msg(*trips):
    """小さな GTFS-RT を手で組む：FeedMessage{ entity{ trip_update{ trip{1:id} stop_time_update{1:seq, 3:{1:delay}} } } }"""
    def vi(n):
        n &= (1 << 64) - 1
        o = b""
        while True:
            n, c = n >> 7, n & 127
            o += bytes([c | (128 if n else 0)])
            if not n:
                return o
    ld = lambda k, b: vi(k << 3 | 2) + vi(len(b)) + b
    it = lambda k, n: vi(k << 3) + vi(n)
    out = ld(1, ld(1, b"2.0"))
    for tid, seq, d in trips:
        out += ld(2, ld(1, b"x") + ld(3, ld(1, ld(1, tid.encode())) + ld(2, it(1, seq) + ld(3, it(1, d)))))
    return out


def test_parse_reads_trip_stop_and_delay():
    assert delays.parse(msg(("平日_A", 52, 146), ("平日_B", 3, 0), ("平日_C", 7, -20))) == [("平日_A", 52, 146), ("平日_B", 3, 0), ("平日_C", 7, -20)]


def test_parse_of_header_only_is_empty():
    assert delays.parse(msg()) == []


def test_profile_takes_last_value_before_the_bus_moves_on(tmp_path):
    """同じ停留所へ向かうあいだ、遅れは1分ごとにふえる。通りすぎる直前の値に、見た間隔の半分を足す"""
    z = tmp_path / "a.zip"
    with zipfile.ZipFile(z, "w") as f:
        for t, q in (("080000", (2, 100)), ("080100", (2, 160)), ("080200", (3, 90)), ("080300", (4, 0))):
            f.writestr(t + ".pb", msg(("平日_A", *q)))
    assert delays.profiles(z) == {"平日_A": [(2, 190), (3, 120), (4, 0)]}


def test_profile_ignores_going_back_and_wild_values(tmp_path):
    z = tmp_path / "a.zip"
    with zipfile.ZipFile(z, "w") as f:
        for t, q in (("080000", (5, 100)), ("080100", (4, 160)), ("080200", (6, 99999)), ("080300", (7, 60))):
            f.writestr(t + ".pb", msg(("平日_A", *q)))
    assert [s for s, _ in delays.profiles(z)["平日_A"]] == [5, 7]


NET = dict(pats=[dict(k=0, q=[1, 2, 3, 4, 5], s=0), dict(k=0, q=[1, 2, 3], s=1), dict(k=1, q=[1, 2], s=2)],
           trips=[[0, 8 * 3600, 0, "b平日_08時00分_系統1"], [0, 9 * 3600, 0, "b平日_09時00分_系統1"], [1, 9 * 3600, 0, "b平日_09時00分_系統2"], [2, 0, 0, "t平日_X"]])


def test_table_uses_own_record_then_same_line_then_same_hour():
    T = delays.table(NET, {"2026-12-21": {"平日_08時00分_系統1": [(1, 0), (3, 90), (5, 120)]}, "2026-12-22": {}})
    assert T["days"] == ["2026-12-21"]  # 記録のない日は入れない
    assert T["own"] == {"0": [0]} and T["profs"][0] == [0, 0, 500, 90, 1000, 120]
    assert T["line"] == {"0": [0]} and 0 in T["hour"]["8"]


def test_table_can_borrow_from_another_service_day():
    """平日の記録がまだ無いあいだ、日曜の同じ系統の記録から形だけ借りる"""
    T = delays.table(NET, {"2026-12-20": {"土日祝_10時00分_系統1": [(1, 30), (5, 30)]}})
    assert T["own"] == {} and T["line"] == {"0": [0]} and T["hour"] == {"10": [0]}


def test_profiles_v_reads_bus_positions(tmp_path):
    """バスの場所の記録（車両位置）から、便ごと・停留所ごとの遅れを出す（michi.cjs）。けさ 7:36 と 7:37 の本物の2つ"""
    z = tmp_path / "20261221_tosaden_v.zip"
    with zipfile.ZipFile(z, "w") as f:
        for t in ("073646", "073746"):
            f.write(f"scripts/fumiato/tests_js/data/ima_20261221_{t}.pb", t + ".pb")
    p = delays.profiles_v(z, "2026-12-21")
    assert len(p) >= 5 and all(t.startswith("平日_") for t in p)
    assert all(isinstance(s, int) and 0 <= d < 5400 for q in p.values() for s, d in q)


def test_day_profiles_prefers_bus_positions(tmp_path, monkeypatch):
    """場所の記録がある日は、それを使う。無い日だけ、届いた遅れの数字（trip_update）を使う"""
    monkeypatch.setattr(delays, "REC", str(tmp_path) + "/")
    (tmp_path / "20261221_tosaden_v.zip").write_bytes(b"")
    (tmp_path / "20261221_tosaden_t.zip").write_bytes(b"")
    (tmp_path / "20261222_tosaden_t.zip").write_bytes(b"")
    used = []
    monkeypatch.setattr(delays, "profiles_v", lambda p, d: used.append(("v", d)) or {"平日_A": [(1, 0)]})
    monkeypatch.setattr(delays, "profiles", lambda p: used.append(("t", p.replace("\\", "/").rsplit("/", 1)[-1][:8])) or {"平日_B": [(1, 0)]})
    assert delays.day_profiles([]) == {"2026-12-21": {"平日_A": [(1, 0)]}, "2026-12-22": {"平日_B": [(1, 0)]}}
    assert used == [("v", "2026-12-21"), ("t", "20261222")]
    assert list(delays.day_profiles(["20261222"])) == ["2026-12-22"]
