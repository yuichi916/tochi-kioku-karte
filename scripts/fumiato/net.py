"""とさでん交通の時刻表（GTFS。平日・土日祝・決まった日だけの便）を、画面の中の計算で使う小さな形にまとめる。"""
import csv, datetime, io, json, math, os, sys, zipfile
from collections import defaultdict

KX, KY = 111320 * math.cos(math.radians(33.55)), 110950
OUT = "docs/fumiato/data/net.json"
DAYS = ("monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday")


def xy(lon, lat):
    return (lon - 133.5) * KX, (lat - 33.55) * KY


def sec(t):
    h, m, s = map(int, t.split(":"))
    return h * 3600 + m * 60 + s


def simplify(P, e):
    """Douglas-Peucker。くり返しで書く（形の点が多いため）"""
    if len(P) < 3:
        return P
    keep = [False] * len(P)
    keep[0] = keep[-1] = True
    todo = [(0, len(P) - 1)]
    while todo:
        i, j = todo.pop()
        (ax, ay), (bx, by) = P[i], P[j]
        L = math.hypot(bx - ax, by - ay)
        best, at = e, -1
        for k in range(i + 1, j):
            x, y = P[k]
            d = abs((bx - ax) * (ay - y) - (ax - x) * (by - ay)) / L if L > 1 else math.hypot(x - ax, y - ay)
            if d > best:
                best, at = d, k
        if at >= 0:
            keep[at] = True
            todo += [(i, at), (at, j)]
    return [p for p, k in zip(P, keep) if k]


def point_at(P, d):
    for (ax, ay), (bx, by) in zip(P, P[1:]):
        L = math.hypot(bx - ax, by - ay)
        if d <= L:
            u = d / L if L else 0
            return ax + (bx - ax) * u, ay + (by - ay) * u
        d -= L
    return P[-1]


def stops_along(P, Q):
    """停留所の列 Q を、形 P の上の距離の列にする。全体で一番ずれが小さい、後もどりしない割り当て（動的計画法）"""
    cum = [0.0]
    for a, b in zip(P, P[1:]):
        cum.append(cum[-1] + math.dist(a, b))
    cand = []
    for x, y in Q:
        c = []
        for i in range(len(P) - 1):
            (ax, ay), (bx, by) = P[i], P[i + 1]
            L = cum[i + 1] - cum[i]
            u = max(0, min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / (L * L))) if L else 0
            c.append((cum[i] + u * L, math.hypot(x - ax - u * (bx - ax), y - ay - u * (by - ay))))
        near = min(d for _, d in c)
        cand.append(sorted((s, d) for s, d in c if d < near + 60))
    cost, back = [d * d for _, d in cand[0]], []
    for a, b in zip(cand, cand[1:]):
        nc, nb, best, at, j = [], [], math.inf, -1, 0
        for s, d in b:
            while j < len(a) and a[j][0] <= s + .5:
                if cost[j] < best:
                    best, at = cost[j], j
                j += 1
            nc.append(best + d * d)
            nb.append(at)
        cost, _ = nc, back.append(nb)
    k = min(range(len(cost)), key=cost.__getitem__)
    if math.isinf(cost[k]):
        raise ValueError("停留所の順が形に合わない")
    out = [cand[-1][k][0]]
    for i in range(len(back) - 1, -1, -1):
        k = back[i][k]
        out.append(cand[i][k][0])
    out = out[::-1]
    for i in range(1, len(out)):
        out[i] = max(out[i], out[i - 1])
    return out


def services(feed, R):
    """運行日。w：月〜日に走るか、a・z：期間、add・del：祝日や年末年始など、特別に走る日・走らない日"""
    C = {r["service_id"]: dict(f=feed[0], n=r["service_id"], w="".join(r[d] for d in DAYS), a=r["start_date"], z=r["end_date"]) for r in R("calendar.txt")}
    X = sorted((r["date"], r["service_id"], r["exception_type"]) for r in R("calendar_dates.txt"))
    for _, s, _ in X:  # 特別な日にだけ走る便
        C.setdefault(s, dict(f=feed[0], n=s, w="0" * 7, a="", z=""))
    for s, c in C.items():
        c["add"], c["del"] = ([d for d, q, k in X if q == s and k == e] for e in "12")
    return C


def running(N, date):
    """その日（YYYYMMDD）に走るダイヤの番号"""
    w = datetime.date(int(date[:4]), int(date[4:6]), int(date[6:])).weekday()
    return [i for i, c in enumerate(N["cal"]) if date in c["add"] or c["w"][w] == "1" and c["a"] <= date <= c["z"] and date not in c["del"]]


def holiday(N, date):
    return any(N["cal"][i]["n"] == "土日祝" for i in running(N, date))


def build(d):
    stops, names, shapes, pats, routes, profs, trips, cal, svc = [], [], [], [], [], [], [], [], []
    pid, sid, rid, fid, yomi, feeds = {}, {}, {}, {}, {}, []
    for feed, kind in (("bus", 0), ("tram", 1)):
        z = zipfile.ZipFile(os.path.join(d, feed + ".zip"))
        R = lambda n, z=z: csv.DictReader(io.TextIOWrapper(z.open(n), encoding="utf-8-sig"))
        ix = {}
        for s in R("stops.txt"):
            ix[s["stop_id"]] = len(names)
            names.append(s["stop_name"])
            stops += [round(v) for v in xy(float(s["stop_lon"]), float(s["stop_lat"]))]
        yomi.update({t["field_value"]: t["translation"] for t in R("translations.txt") if t["table_name"] == "stops" and t["language"] == "ja-Hrkt"})
        raw, st = defaultdict(list), defaultdict(list)
        for p in R("shapes.txt"):
            raw[p["shape_id"]].append((int(p["shape_pt_sequence"]), xy(float(p["shape_pt_lon"]), float(p["shape_pt_lat"]))))
        for s in R("stop_times.txt"):
            st[s["trip_id"]].append((int(s["stop_sequence"]), ix[s["stop_id"]], sec(s["arrival_time"]), sec(s["departure_time"])))
        feeds.append((feed, kind, raw, st, list(R("trips.txt")), services(feed, R)))
    # 平日を先に。遅れの表（delays.json）は便の番号で引くので、平日の番号を変えない
    for name in ("平日", "土日祝", None):
        for feed, kind, raw, st, T, C in feeds:
            for c in [c for n, c in C.items() if (n == name if name else n not in ("平日", "土日祝"))]:
                cal.append(c)
                for t in T:
                    if t["service_id"] != c["n"]:
                        continue
                    v = sorted(st[t["trip_id"]])
                    r = feed + t["route_id"]
                    if r not in rid:
                        rid[r] = len(routes)
                        routes.append(r)
                    key = (feed, t["shape_id"], r, tuple((q[0], q[1]) for q in v))
                    if key not in pid:
                        sk = feed + t["shape_id"]
                        if sk not in sid:
                            P = [(round(x), round(y)) for x, y in simplify([p for _, p in sorted(raw[t["shape_id"]])], 5)]
                            sid[sk] = len(shapes)
                            shapes.append([c for p in P for c in p])
                        S = shapes[sid[sk]]
                        pid[key] = len(pats)
                        along = stops_along(list(zip(S[::2], S[1::2])), [(stops[q[1] * 2], stops[q[1] * 2 + 1]) for q in v])
                        pats.append(dict(s=sid[sk], k=kind, r=rid[r], st=[q[1] for q in v], q=[q[0] for q in v], d=[round(x) for x in along]))
                    t0 = v[0][2]
                    prof = tuple(c for q in v for c in (q[2] - t0, q[3] - t0))
                    if prof not in fid:
                        fid[prof] = len(profs)
                        profs.append(list(prof))
                    trips.append([pid[key], t0, fid[prof], feed[0] + t["trip_id"]])
                    svc.append(str(len(cal) - 1))
    return dict(stops=stops, names=names, shapes=shapes, pats=pats, routes=routes, profs=profs, trips=trips, yomi=yomi, cal=cal, svc="".join(svc))


if __name__ == "__main__":
    N = build("data_raw/kukan/gtfs/")
    s = json.dumps(N, ensure_ascii=False, separators=(",", ":"))
    open(OUT, "w", encoding="utf-8").write(s)
    print(len(s.encode()) // 1024, "KB", {k: len(v) for k, v in N.items()})
