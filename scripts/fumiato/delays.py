"""1分ごとの記録（GTFS-RT）から、日 × 便 × 停留所の遅れの表を作る。平日の分と、土日祝の分（h）を分ける。
バスの場所の記録（車両位置）がある日は、場所から出す（michi.cjs。「今から出る」の今の遅れと同じ決め方）。
無い日だけ、届いた遅れの数字（trip_update）を使う：値は「いま − 次の停留所の時刻表の時刻」。通りすぎる直前の値に、見た間隔の半分（30秒）を足す。
12/21 の記録では、遅れの数字のほうが、場所から測るより始発で約43秒、とちゅうで約13秒おそく出た。"""
import argparse, glob, json, os, re, subprocess, tempfile, zipfile
from collections import defaultdict
import net

REC, OUT = "data_raw/fumiato/rt/", "docs/fumiato/data/delays.json"
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
WILD = 5400  # 90分をこえる値は、便の取りちがえとみなして使わない


def varint(b, i):
    r = s = 0
    while True:
        c = b[i]
        i += 1
        r |= (c & 127) << s
        s += 7
        if c < 128:
            return r, i


def fields(b):
    i, out = 0, []
    while i < len(b):
        k, i = varint(b, i)
        w = k & 7
        if w == 0:
            v, i = varint(b, i)
        elif w == 2:
            n, i = varint(b, i)
            v, i = b[i:i + n], i + n
        else:
            n = 4 if w == 5 else 8
            v, i = b[i:i + n], i + n
        out.append((k >> 3, v))
    return out


def parse(b):
    out = []
    for k, e in fields(b):
        if k != 2:
            continue
        for kk, tu in fields(e):
            if kk != 3:
                continue
            f = fields(tu)
            tid = next((dict(fields(v)).get(1, b"").decode() for n, v in f if n == 1), None)
            for n, v in f:
                d = dict(fields(v)) if n == 2 else {}
                ev = dict(fields(d.get(3) or d.get(2) or b""))
                if tid and 1 in d and 1 in ev:
                    s = ev[1]
                    out.append((tid, d[1], s - (1 << 64) if s >> 63 else s))
    return out


def profiles(path):
    last = defaultdict(dict)
    with zipfile.ZipFile(path) as z:
        for n in sorted(z.namelist()):
            for tid, seq, d in parse(z.read(n)):
                q = last[tid]
                if abs(d) > WILD or q and seq < max(q):
                    continue
                q[seq] = d
    return {t: [(s, d + 30 if d > 0 else 0) for s, d in sorted(q.items())] for t, q in last.items() if q}


def profiles_v(path, day):
    """バスの場所の記録（車両位置の zip）から、{便: [(停留所の番号, 遅れ秒)]}。計算は michi.cjs"""
    with tempfile.TemporaryDirectory() as tmp:
        with zipfile.ZipFile(path) as z:
            for n in z.namelist():
                if re.fullmatch(r"\d{6}\.pb", n):
                    z.extract(n, tmp)
        out = subprocess.run(["node", os.path.join(HERE, "michi.cjs"), day, tmp], cwd=ROOT, capture_output=True, check=True).stdout
    return {t: [tuple(x) for x in q] for t, q in json.loads(out).items()}


def day_profiles(want):
    """記録のある日ごとの {日: {便: [(停留所の番号, 遅れ秒)]}}。want（yyyymmdd の並び）が空なら全部"""
    days = sorted({os.path.basename(p)[:8] for p in glob.glob(REC + "*_tosaden_[vt].zip")})
    out = {}
    for d in days:
        if want and d not in want:
            continue
        v, t = REC + d + "_tosaden_v.zip", REC + d + "_tosaden_t.zip"
        out[f"{d[:4]}-{d[4:6]}-{d[6:]}"] = profiles_v(v, f"{d[:4]}-{d[4:6]}-{d[6:]}") if os.path.exists(v) else profiles(t)
    return out


def table(N, rec):
    """自分の便の記録 own → 同じ系統 line → 同じ時間帯 hour の順に使う。遅れの形は [通った割合(千分率), 秒, …]"""
    trip = {t[3][1:]: i for i, t in enumerate(N["trips"]) if t[3][0] == "b"}
    sys_of = lambda t: re.search(r"系統(\d+)", t).group(1)
    pats = defaultdict(set)
    for pat, _, _, tid in N["trips"]:
        if tid[0] == "b":
            pats[sys_of(tid)].add(pat)
    days = [d for d in sorted(rec) if rec[d]]
    profs, own, line, hour = [], {}, defaultdict(list), defaultdict(list)
    for di, day in enumerate(days):
        for tid, q in sorted(rec[day].items()):
            P = sorted(pats.get(sys_of(tid), ()))
            seq = N["pats"][P[0]]["q"] if P else None
            if not seq:
                continue
            n = len(seq) - 1
            pts = [(1000 * seq.index(s) / n, d) for s, d in q if s in seq]
            if not pts:
                continue
            i = len(profs)
            profs.append([round(c) for p in net.simplify(pts, 15) for c in p])
            if tid in trip:
                own.setdefault(str(trip[tid]), [-1] * len(days))[di] = i
            for p in P:
                line[str(p)].append(i)
            hour[str(int(re.search(r"_(\d+)時", tid).group(1)))].append(i)
    return dict(days=days, profs=profs, own=own, line=dict(line), hour=dict(hour))


if __name__ == "__main__":
    a = argparse.ArgumentParser()
    a.add_argument("--days", default="", help="使う日（20261221,20261222,…）。なければ全部")
    want = [d for d in a.parse_args().days.split(",") if d]
    rec = day_profiles(want)
    N = json.load(open(net.OUT, encoding="utf-8"))
    off = {d for d in rec if net.holiday(N, d.replace("-", ""))}
    # 平日のダイヤには平日の記録、土日祝のダイヤ（h）には休みの日の記録。平日の記録がまだ無いあいだは、前に作った表を残す
    work = {d: q for d, q in rec.items() if d not in off}
    T = table(N, work) if any(work.values()) else {k: v for k, v in json.load(open(OUT)).items() if k != "h"}
    T["h"] = table(N, {d: rec[d] for d in off})
    s = json.dumps(T, separators=(",", ":"))
    open(OUT, "w").write(s)
    for n, t in (("平日", T), ("土日祝", T["h"])):
        v = sorted(x for p in t["profs"] for x in p[1::2])
        print(n, len(s) // 1024, "KB", t["days"], "便", len(t["profs"]), "自分の記録", len(t["own"]), "系統", len(t["line"]), "遅れ 中央 %d 秒、9割目 %d 秒" % (v[len(v) // 2], v[int(len(v) * .9)]) if v else "")
