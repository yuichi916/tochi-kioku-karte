import csv, io, zipfile
import pytest
import net

DIR = "data_raw/kukan/gtfs/"


@pytest.fixture(scope="module")
def N():
    return net.build(DIR)


def test_trips_of_every_service_day(N):
    """平日（バス・電車）を先に、そのあとに土日祝と、決まった平日だけの電車。平日の便の番号は、ほかのダイヤを足しても変わらない"""
    n = {c["f"] + c["n"]: N["svc"].count(str(i)) for i, c in enumerate(N["cal"])}
    assert n == {"b平日": 398, "t平日": 528, "b土日祝": 320, "t土日祝": 487, "t●": 9}
    assert len(N["svc"]) == len(N["trips"]) == sum(n.values())
    assert set(N["svc"][:398 + 528]) == {"0", "1"}
    for s, (_, _, _, tid) in zip(N["svc"], N["trips"]):
        c = N["cal"][int(s)]
        assert tid.startswith(c["f"] + c["n"] + "_")


def test_calendar_is_same_as_gtfs(N):
    """曜日・期間・特別な日（祝日と年末年始）が、元のデータと同じ"""
    for c in N["cal"]:
        z = zipfile.ZipFile(DIR + {"b": "bus", "t": "tram"}[c["f"]] + ".zip")
        R = lambda n: csv.DictReader(io.TextIOWrapper(z.open(n), encoding="utf-8-sig"))
        row = next((r for r in R("calendar.txt") if r["service_id"] == c["n"]), None)
        if row:
            assert c["w"] == "".join(row[d] for d in net.DAYS) and [c["a"], c["z"]] == [row["start_date"], row["end_date"]]
        else:
            assert c["w"] == "0000000"
        for kind, k in (("1", "add"), ("2", "del")):
            assert c[k] == sorted(r["date"] for r in R("calendar_dates.txt") if r["service_id"] == c["n"] and r["exception_type"] == kind)


@pytest.mark.parametrize("date, want", [("20261221", ["b平日", "t平日", "t●"]), ("20261225", ["b平日", "t平日"]), ("20261226", ["b土日祝", "t土日祝"]), ("20261230", ["b土日祝", "t土日祝"]),
    ("20270101", ["b土日祝", "t土日祝"]), ("20270104", ["b平日", "t平日"]), ("20270111", ["b土日祝", "t土日祝"]), ("20270123", ["b土日祝", "t土日祝"])])
def test_which_timetable_runs_on_the_day(N, date, want):
    """祝日・年末年始・学校のある平日"""
    assert [N["cal"][i]["f"] + N["cal"][i]["n"] for i in net.running(N, date)] == want
    assert net.holiday(N, date) == ("b土日祝" in want)


def test_distance_along_shape_never_goes_back(N):
    for p in N["pats"]:
        assert len(p["d"]) == len(p["st"])
        assert all(b >= a for a, b in zip(p["d"], p["d"][1:]))


def test_stop_is_on_its_shape(N):
    """停留所の場所と、形の上の点の間が近い（120m より離れるのは1%まで）"""
    far = n = 0
    for p in N["pats"]:
        S = N["shapes"][p["s"]]
        P = list(zip(S[::2], S[1::2]))
        for s, d in zip(p["st"], p["d"]):
            x, y = net.point_at(P, d)
            n += 1
            far += ((x - N["stops"][s * 2]) ** 2 + (y - N["stops"][s * 2 + 1]) ** 2) ** .5 > 120
    assert far / n < .01


def test_times_are_same_as_gtfs(N):
    """元の時刻表と、便ごとの時刻が全部同じ"""
    want = {}
    for feed in ("bus", "tram"):
        z = zipfile.ZipFile(DIR + feed + ".zip")
        R = lambda n: csv.DictReader(io.TextIOWrapper(z.open(n), encoding="utf-8-sig"))
        for s in R("stop_times.txt"):
            want.setdefault(feed[0] + s["trip_id"], []).append((int(s["stop_sequence"]), net.sec(s["arrival_time"]), net.sec(s["departure_time"])))
    got = {}
    for pat, t0, prof, tid in N["trips"]:
        q = N["profs"][prof]
        got[tid] = [(t0 + a, t0 + b) for a, b in zip(q[::2], q[1::2])]
    assert got == {k: [(a, b) for _, a, b in sorted(v)] for k, v in want.items()}


def test_seq_numbers_are_kept(N):
    """遅れの記録は stop_sequence で来るので、番号を残す（路面電車は番号が飛ぶ）"""
    for p in N["pats"]:
        assert len(p["q"]) == len(p["st"]) and p["q"] == sorted(p["q"])


def test_every_stop_has_a_reading(N):
    """ひらがなでもさがせるように、読みを全部の停留所に付ける"""
    assert all(N["yomi"].get(n) for n in N["names"])
    assert N["yomi"]["はりまや橋"] == "はりまやばし"
