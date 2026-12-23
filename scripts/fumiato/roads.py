"""国土地理院の道路中心線を、歩く道のつながり（グラフ）にして docs/fumiato/data/roads.bin に書く。"""
import glob, json, math, os, struct, zlib
from collections import defaultdict
import net

OUT = "docs/fumiato/data/roads.bin"
TILES = "data_raw/kukan/tiles/experimental_rdcl/**/*.geojson"
BOX = (-1480, -8560, 13780, 7150)  # 道のデータがある範囲（m）
STUB, SNAP = 30, 90


def length(P):
    return sum(math.dist(a, b) for a, b in zip(P, P[1:]))


def lines(paths):
    seen = set()
    for f in paths:
        for ft in json.load(open(f, encoding="utf-8"))["features"]:
            p, g = ft["properties"], ft["geometry"]
            if "高速" in str(p.get("rdCtg")) or p.get("motorway") == 1:
                continue
            for L in [g["coordinates"]] if g["type"] == "LineString" else g["coordinates"]:
                P = []
                for c in L:
                    q = tuple(round(v) for v in net.xy(*c[:2]))
                    if not P or q != P[-1]:
                        P.append(q)
                k = min(tuple(P), tuple(P[::-1]))
                if len(P) > 1 and k not in seen:
                    seen.add(k)
                    yield P


def merge(E):
    """次数2の点をまとめて、1本の線にする。E は点の列の一覧"""
    at = defaultdict(list)
    for i, P in enumerate(E):
        at[P[0]].append(i)
        at[P[-1]].append(i)
    done, out = [False] * len(E), []

    def grow(P, i):
        while len(at[P[-1]]) == 2 and P[-1] != P[0]:
            j = at[P[-1]][0] if at[P[-1]][0] != i else at[P[-1]][1]
            if done[j]:
                break
            done[j] = True
            Q = E[j]
            P = P + (Q[1:] if Q[0] == P[-1] else Q[::-1][1:])
            i = j
        return P

    for i, P in enumerate(E):
        if done[i]:
            continue
        done[i] = True
        P = grow(list(P), i)
        out.append(grow(P[::-1], i)[::-1] if len(at[P[0]]) == 2 else P)
    return out


def prune(E):
    n = defaultdict(int)
    for P in E:
        n[P[0]] += 1
        n[P[-1]] += 1
    return [P for P in E if not ((n[P[0]] == 1) != (n[P[-1]] == 1) and length(P) < STUB)]


def biggest(E):
    up = {}

    def root(a):
        while up.setdefault(a, a) != a:
            up[a] = a = up[up[a]]
        return a

    for P in E:
        up[root(P[0])] = root(P[-1])
    w = defaultdict(float)
    for P in E:
        w[root(P[0])] += length(P)
    top = max(w, key=w.get)
    return [P for P in E if root(P[0]) == top]


def join_stops(E, stops):
    """停留所を、一番近い道の途中に点として足す"""
    G, cell = 100, defaultdict(set)
    for i, P in enumerate(E):
        for (ax, ay), (bx, by) in zip(P, P[1:]):
            n = int(math.dist((ax, ay), (bx, by)) / 50) + 1
            for k in range(n + 1):
                cell[int((ax + (bx - ax) * k / n) // G), int((ay + (by - ay) * k / n) // G)].add(i)
    cut, at = defaultdict(list), [None] * len(stops)
    for s, (x, y) in enumerate(stops):
        best = (SNAP, None, None, None)
        for i in {i for u in (-1, 0, 1) for v in (-1, 0, 1) for i in cell.get((int(x // G) + u, int(y // G) + v), ())}:
            for j, ((ax, ay), (bx, by)) in enumerate(zip(E[i], E[i][1:])):
                L2 = (bx - ax) ** 2 + (by - ay) ** 2
                u = max(0, min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / L2))
                q = (ax + u * (bx - ax), ay + u * (by - ay))
                d = math.dist(q, (x, y))
                if d < best[0]:
                    best = (d, i, j + u, (round(q[0]), round(q[1])))
        if best[1] is not None:
            cut[best[1]].append((best[2], best[3]))
            at[s] = best[3]
    out = []
    for i, P in enumerate(E):
        rest, pos = [P[0]], 0
        for u, q in sorted(cut.get(i, ())):
            while pos + 1 <= u:
                pos += 1
                if P[pos] != rest[-1]:
                    rest.append(P[pos])
            if q == rest[0] and len(rest) == 1 or q == P[-1]:
                continue
            if q != rest[-1]:
                rest.append(q)
            out.append(rest)
            rest = [q]
        for q in P[pos + 1:]:
            if q != rest[-1]:
                rest.append(q)
        if len(rest) > 1:
            out.append(rest)
    return out, at


def build(paths, stops):
    E = merge(list(lines(paths)))
    for _ in range(2):
        E = merge(prune(E))
    E = biggest(E)
    E, at = join_stops(E, stops)
    best = {}
    for P in E:
        if P[0] == P[-1]:
            continue
        k = tuple(sorted((P[0], P[-1])))
        L = length(P)
        if k not in best or L < best[k][0]:
            best[k] = (L, P)
    nodes = sorted({p for k in best for p in k}, key=lambda p: (p[1] // 300, p[0]))
    ix = {p: i for i, p in enumerate(nodes)}
    edges = sorted((ix[P[0]], ix[P[-1]], min(65535, round(L * 5)) / 5, net.simplify(P, 4)[1:-1][:255]) for L, P in best.values())
    return dict(nodes=nodes, edges=edges, stops=[ix.get(p, -1) if p else -1 for p in at])


def pack(g):
    """点 → 停留所 → 線 → 途中の点。長さは 20cm きざみ。ブラウザでそのまま並びとして読めるよう2バイトでそろえる"""
    n, e = g["nodes"], g["edges"]
    mid = [c for q in e for p in q[3] for c in p]
    b = struct.pack("<4I", len(n), len(g["stops"]), len(e), len(mid) // 2)
    b += struct.pack(f"<{len(n)}h{len(n)}h", *(p[0] for p in n), *(p[1] for p in n))
    b += struct.pack(f"<{len(g['stops'])}H", *(65535 if s < 0 else s for s in g["stops"]))
    for f in (lambda q: q[0], lambda q: q[1], lambda q: round(q[2] * 5), lambda q: len(q[3])):
        b += struct.pack(f"<{len(e)}H", *map(f, e))
    b += struct.pack(f"<{len(mid)}h", *mid)
    return zlib.compress(b, 9)


def unpack(b):
    b = zlib.decompress(b)
    n, s, e, m = struct.unpack_from("<4I", b)
    at = 16

    def take(k, c):
        nonlocal at
        v = struct.unpack_from(f"<{k}{c}", b, at)
        at += 2 * k
        return v

    X, Y, S, A, B, L, K, M = take(n, "h"), take(n, "h"), take(s, "H"), take(e, "H"), take(e, "H"), take(e, "H"), take(e, "H"), take(m * 2, "h")
    edges, j = [], 0
    for a, c, l, k in zip(A, B, L, K):
        edges.append((a, c, l / 5, list(zip(M[j:j + 2 * k:2], M[j + 1:j + 2 * k:2]))))
        j += 2 * k
    return dict(nodes=list(zip(X, Y)), edges=edges, stops=[-1 if v == 65535 else v for v in S])


def stop_points():
    s = json.load(open(net.OUT, encoding="utf-8"))["stops"]
    return list(zip(s[::2], s[1::2]))


_real = None


def real():
    global _real
    _real = _real or build(sorted(glob.glob(TILES, recursive=True)), stop_points())
    return _real


if __name__ == "__main__":
    g = real()
    b = pack(g)
    open(OUT, "wb").write(b)
    print(len(b) // 1024, "KB", {k: len(v) for k, v in g.items()}, "途中の点", sum(len(q[3]) for q in g["edges"]), "乗った停留所", sum(v >= 0 for v in g["stops"]))
