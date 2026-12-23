"""core.js の plan と答え合わせをする例を作る。書き方をわざと変える：停留所ごとの時刻を、もう動かなくなるまで何度もゆるめる（Bellman-Ford）。"""
import json, math, random, sys
import networkx as nx
sys.path.insert(0, "scripts/fumiato")
import net, roads
random.seed(4)
N = json.load(open(net.OUT, encoding="utf-8")); g = roads.unpack(open(roads.OUT, "rb").read())
G = nx.Graph()
for a, b, L, _ in g["edges"]: G.add_edge(a, b, w=L)
S = list(zip(N["stops"][::2], N["stops"][1::2])); at = g["stops"]; by = {}
for s, n in enumerate(at):
    if n >= 0: by.setdefault(n, []).append(s)
def walk(n, r): return {s: d for m, d in nx.single_source_dijkstra_path_length(G, n, cutoff=r, weight="w").items() for s in by.get(m, ())}
foot = []
for s, n in enumerate(at):
    w = walk(n, 450) if n >= 0 else {t: 1.3 * math.dist(S[s], S[t]) for t in range(len(S)) if math.dist(S[s], S[t]) < 330}
    w.pop(s, None); foot.append(w)
for s, w in enumerate(foot):          # 道に乗らない停留所どうしは、両側から同じに
    for t, d in w.items(): foot[t].setdefault(s, d)
conns = []
for pat, t0, prof, _ in N["trips"]:
    p, q = N["pats"][pat], N["profs"][prof]
    conns.append([(p["st"][i], t0 + q[2 * i], t0 + q[2 * i + 1]) for i in range(len(p["st"]))])
def solve(o, d, t0, v):
    src, dst = walk(o, 1200), walk(d, 1200); T = {s: t0 + x / v for s, x in src.items()}
    # 乗ったあとの到着 → 歩いての乗りかえは1回まで（歩いてすぐまた歩くことはしない）
    ride = {}; change = True
    while change:
        change = False
        for tr in conns:
            on = False
            for s, a, b in tr:
                if on and a < ride.get(s, 9e9):
                    ride[s] = a; change = True
                    for t, x in [(s, 0), *foot[s].items()]:
                        if a + x / v < T.get(t, 9e9): T[t] = a + x / v
                if T.get(s, 9e9) <= b: on = True
    best = min([ride[s] + dst[s] / v for s in dst if s in ride], default=None)
    try: w = nx.dijkstra_path_length(G, o, d, weight="w")
    except nx.NetworkXNoPath: w = 9e9
    return best, w
out = []
while len(out) < 60:
    o, d = random.randrange(len(g["nodes"])), random.randrange(len(g["nodes"])); t0 = random.choice([7, 9.5, 12, 16.3, 18, 20.5]) * 3600
    best, w = solve(o, d, int(t0), 80 / 60); out.append(dict(o=o, d=d, t0=int(t0), arr=best and round(best, 1), walk=round(w, 1)))
json.dump(out, open("scripts/fumiato/tests_js/answers.json", "w")); print(out[:5], sum(x["arr"] is None for x in out), "件は着けない")
