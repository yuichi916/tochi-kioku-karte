"""海岸線（国土数値情報）・家の点（道路中心線から）・標高（国土地理院 dem_png）を、絵のための小さな形にする。
家の形と数は飾り。標高は hanga/dem.py が作ったます目（1024×672、横どなりとの差、20cm きざみ、-1 は海）をそのまま使う。"""
import base64, glob, json, math, random, re, struct, zlib
import net

OUT = "docs/fumiato/data/"
N03 = "data_raw/kukan/ksj/N03/N03-20250101_39.geojson"
BB = (133.440, 133.665, 33.455, 33.635)


def coast():
    (x0, y0), (x1, y1) = net.xy(BB[0], BB[2]), net.xy(BB[1], BB[3])
    out = []
    for f in json.load(open(N03, encoding="utf-8"))["features"]:
        g = f["geometry"]
        for poly in [g["coordinates"]] if g["type"] == "Polygon" else g["coordinates"]:
            P = [net.xy(*c[:2]) for c in poly[0]]
            if not any(x0 - 500 < x < x1 + 500 and y0 - 500 < y < y1 + 500 for x, y in P):
                continue
            h = len(P) // 2
            P = net.simplify(P[:h + 1], 14)[:-1] + net.simplify(P[h:], 14)
            if len(P) > 4:
                out.append([round(c) for p in P for c in p])
    return dict(bb=[round(v) for v in (x0, y0, x1, y1)], land=out)


def inside(c, x, y):
    n = 0
    for L in c["land"]:
        P = list(zip(L[::2], L[1::2]))
        for (ax, ay), (bx, by) in zip(P, P[1:] + P[:1]):
            n += (ay > y) != (by > y) and x < (bx - ax) * (y - ay) / (by - ay) + ax
    return n % 2 == 1


def houses():
    rnd, G, cell = random.Random(3), 62, {}
    for f in sorted(glob.glob("data_raw/kukan/tiles/experimental_rdcl/**/*.geojson", recursive=True)):
        for ft in json.load(open(f, encoding="utf-8"))["features"]:
            g = ft["geometry"]
            for L in [g["coordinates"]] if g["type"] == "LineString" else g["coordinates"]:
                P = [net.xy(*c[:2]) for c in L]
                for a, b in zip(P, P[1:]):
                    d = math.dist(a, b) or 1
                    n = int(d / 30)
                    nx, ny = -(b[1] - a[1]) / d, (b[0] - a[0]) / d
                    for i in range(n + 1):
                        if rnd.random() > .5:
                            continue
                        u, s = (i + rnd.random() * .6) / (n + 1), rnd.choice((-24, 24))
                        x, y = a[0] + (b[0] - a[0]) * u + nx * s, a[1] + (b[1] - a[1]) * u + ny * s
                        cell.setdefault((int(x // G), int(y // G)), (round(x), round(y), round(math.degrees(math.atan2(b[1] - a[1], b[0] - a[0])) % 180)))
    v = list(cell.values())
    rnd.shuffle(v)
    return v[:30000]


def pack_houses(v):
    return zlib.compress(struct.pack(f"<{len(v) * 3}h", *(q[k] for k in range(3) for q in v)), 9)


def read_houses(b):
    b = zlib.decompress(b)
    v = struct.unpack(f"<{len(b) // 2}h", b)
    n = len(v) // 3
    return list(zip(v[:n], v[n:2 * n], v[2 * n:]))


if __name__ == "__main__":
    c = coast()
    s = json.dumps(c, separators=(",", ":"))
    open(OUT + "coast.json", "w").write(s)
    h = houses()
    b = pack_houses(h)
    open(OUT + "houses.bin", "wb").write(b)
    d = base64.b64decode(re.search(r'"(.+)"', open("submission/odpt2026-2/hanga/dem.js").read()).group(1))
    open(OUT + "dem.bin", "wb").write(d)
    print("海岸", len(s) // 1024, "KB  家", len(h), len(b) // 1024, "KB  標高", len(d) // 1024, "KB")
