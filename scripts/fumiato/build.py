"""docs/fumiato/ の index.html（2Dの地図。map/）と rittai.html（立体。src/）を作る。

--map と --one は、データも入れた1枚ものの見本を作る（順に、地図＋立体／立体だけ）。
"""
import base64, json, os, sys
from datetime import date

HERE = os.path.dirname(os.path.abspath(__file__)) + "/src/"
DATA = "docs/fumiato/data/"
PARTS = dict(CORE="core.js", WORKER="worker.js", SHADERS="shaders.js", GL="gl.js", FIG="figures.js", STORY="story.js", WORLD="world.js", SCENE="scene.js", UI="ui.js")
CONTACT = "https://github.com/yuichi916/tochi-kioku-karte/issues"  # 1作目と同じ問い合わせ先
read = lambda p: open(p, encoding="utf-8").read()


def once(s, k, v):
    assert s.count(k) == 1, (k, s.count(k))
    return s.replace(k, v)


inline = lambda: json.dumps({f: base64.b64encode(open(DATA + f, "rb").read()).decode() for f in sorted(os.listdir(DATA))})


def when(T):
    """遅れを記録した日の言い方。平日のダイヤと土日祝のダイヤで記録の日がちがえば、両方を書く"""
    W, H = T["days"], T.get("h", T)["days"]
    one = lambda d: f"{d.month}月{d.day}日" + ("" if len(W) > 3 and d.isoformat() in W else f"（{'月火水木金土日'[d.weekday()]}）")
    say = lambda D: "・".join(one(date.fromisoformat(d)) for d in D) if len(D) < 4 else f"{one(date.fromisoformat(D[0]))}から{one(date.fromisoformat(D[-1]))}までの{len(D)}日"
    return say(W) if W == H else f"平日は{say(W)}、土日祝は{say(H)}"


def record():
    """遅れの表：(表, 平日のダイヤに休みの日の記録を借りているか, core.js が日を水ましする少なさか)"""
    T = json.load(open(DATA + "delays.json"))
    return T, any(date.fromisoformat(d).weekday() > 4 for d in T["days"]), len(T["days"]) < 8


def days_note(T=None):
    T = T or record()[0]
    rough, few = any(date.fromisoformat(d).weekday() > 4 for d in T["days"]), len(T["days"]) < 8
    s = f"遅れは、{when(T)}に、1分ごとに記録しました。"
    if few:
        s += "記録がまだ少ないので、同じ路線や、同じ時間帯に走ったほかのバスの遅れもまぜて、1人ずつえらんでいます。"
    return s + ("平日の記録がまだ無いので、平日のダイヤにも、休みの日の記録を当てはめています。ためしの数字です。" if rough else "")


def page(one):
    """立体のページ"""
    s = once(read(HERE + "page.html"), "<!--INFO-->", read(HERE + "info.html"))
    s = once(s, "<!--DAYS-->", days_note())
    s = once(s, "<!--CONTACT-->", f'<a href="{CONTACT}" rel="noopener">GitHub の Issues</a>へお願いします。')
    # 見本は、動きをひかえる設定でも始まりの動きを見せる
    s = once(s, "/*INLINE*/", f"window.FULL=1;window.INLINE={inline()}" if one else "")
    for k, f in PARTS.items():
        s = once(s, f"/*{k}*/", read(HERE + f))
    return s


def flat(one):
    """見慣れた2Dの地図の画面（いまの主な画面）。計算と、人の動き（story.js の前半）は立体と同じものを使う"""
    M = os.path.dirname(os.path.abspath(__file__)) + "/map/"
    T, rough, _ = record()
    vary = "バスの遅れと歩く速さが、1人ずつちがいます。"
    s = once(read(M + "page.html"), "<!--ABOUT-->", read(M + "about.html"))
    s = once(s, "<!--LEAD2-->", vary)
    s = once(s, "<!--DAYS-->", f"とさでん交通の時刻表と、{when(T)}に記録した本物のバスの遅れで計算。「今から出る」の時は、今走っているバスの場所も使います（路面電車は、今の場所のデータがありません）。" + ("休みの日の記録なので、いまはためしの数字です。" if rough else ""))
    s = once(s, "<!--DAYS2-->", days_note())
    s = once(s, "<!--WHEN-->", f"ふだんの遅れ方（{when({'days': T['days']})}の記録）で計算")
    s = once(s, "<!--CONTACT-->", f'<a href="{CONTACT}" rel="noopener">GitHub の Issues</a>へお願いします。')
    # 1枚ものの見本には、データと立体のページも入れる
    s = once(s, "/*INLINE*/", f"window.FULL=1;window.INLINE={inline()};window.RITTAI=" + json.dumps(page(False)).replace("<", "\\u003c") if one else "")
    move = read(HERE + "story.js").split("// ---- 踏みあとの粒")[0]
    for k, v in dict(CORE=read(HERE + "core.js"), WORKER=read(M + "work.js"), SLIP=read(M + "slip.js"), MOVE=move, VIEW=read(M + "ima.js") + read(M + "tell.js") + read(M + "kiru.js") + read(M + "view.js")).items():
        s = once(s, f"/*{k}*/", v)
    return s


def save(out, s):
    open(out, "w", encoding="utf-8", newline="\n").write(s)
    print(out, len(s.encode()) // 1024, "KB")


if __name__ == "__main__":
    if "--map" in sys.argv:
        save("submission/odpt2026-2/見本_地図.html", flat(True))
    elif "--one" in sys.argv:
        save("submission/odpt2026-2/踏みあと.html", page(True))
    else:
        save("docs/fumiato/index.html", flat(False))
        save("docs/fumiato/rittai.html", page(False))
