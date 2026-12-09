"""土地の記憶カルテ：不動産情報ライブラリにつなぐ、手元だけの中継。

不動産情報ライブラリのAPIは、キーをリクエストのヘッダーに付けて呼ぶ。
キーは第三者に見せてはいけない（API利用規約 第8条2項）し、ブラウザから直接
呼ぶとCORSで止まる（API操作説明）。そこで、このスクリプトが

  - docs/ を http://127.0.0.1:8788/ で配り（試作ページ）、
  - /lib/ 以下に来た問い合わせだけを、キーを付けてライブラリへ取り次ぐ。

ページとAPIが同じ住所になるので、ブラウザにキーは渡らない。

キーの置き場所：環境変数 REINFOLIB_KEY_FILE、なければ ~/.secrets/reinfolib.key
（1行にキーだけ。このリポジトリの外に置く）。

  python scripts/reinfolib_local.py           # 起動して http://127.0.0.1:8788/zenkoku/ を開く
  python scripts/reinfolib_local.py --port 8790

取ってきた答えは data_raw/reinfolib_cache/ に残し、2回目からはそこを読む
（ライブラリに同じ問い合わせを繰り返さないため）。問い合わせは0.8秒以上あけ、
いつ何を聞いたかを data_raw/reinfolib_access.log に残す（規約 第8条7項）。
ログにキーは書かない。
"""
from __future__ import annotations

import argparse
import gzip
import hashlib
import http.server
import json
import os
import re
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DOCS = ROOT / "docs"
CACHE = ROOT / "data_raw" / "reinfolib_cache"
LOG = ROOT / "data_raw" / "reinfolib_access.log"
UPSTREAM = "https://www.reinfolib.mlit.go.jp/ex-api/external/"
MIN_GAP = 0.8  # 秒。連続して投げない（API操作説明 Q.3）

# 取り次ぐAPIと、通してよいパラメータ（それ以外は捨てる）
ALLOW = {
    "XST001": {"z": r"^(9|1[0-5])$", "x": r"^\d{1,6}$", "y": r"^\d{1,6}$", "disastertype_code": r"^\d{2}(,\d{2})*$"},
    "XPT002": {"z": r"^1[3-5]$", "x": r"^\d{1,6}$", "y": r"^\d{1,6}$", "year": r"^(199[5-9]|20\d\d)$",
               "priceClassification": r"^[01]$", "useCategoryCode": r"^\d{2}(,\d{2})*$"},
    "XIT001": {"year": r"^20\d\d$", "quarter": r"^[1-4]$", "city": r"^\d{5}$", "area": r"^\d{2}$",
               "priceClassification": r"^0[12]$"},
}
TILE_APIS = {"XST001", "XPT002"}  # response_format=geojson を付けるもの


def key_path() -> Path:
    return Path(os.environ.get("REINFOLIB_KEY_FILE") or Path.home() / ".secrets" / "reinfolib.key")


def read_key() -> str | None:
    p = key_path()
    try:
        k = p.read_text(encoding="utf-8-sig").strip()
    except OSError:
        return None
    return k or None


_lock = threading.Lock()
_last = [0.0]


def log(line: str) -> None:
    LOG.parent.mkdir(parents=True, exist_ok=True)
    with LOG.open("a", encoding="utf-8") as f:
        f.write(f"{time.strftime('%Y-%m-%d %H:%M:%S')}\t{line}\n")


def fetch(api: str, params: dict[str, str]) -> tuple[int, bytes, bool]:
    """(状態, JSONの中身, キャッシュから読んだか)。データが無いときは空の答えにそろえる。"""
    q = dict(sorted(params.items()))
    if api in TILE_APIS:
        q["response_format"] = "geojson"
    qs = urllib.parse.urlencode(q)
    name = hashlib.sha1(f"{api}?{qs}".encode()).hexdigest()[:20]
    cp = CACHE / api / f"{name}.json"
    if cp.exists():
        return 200, cp.read_bytes(), True
    key = read_key()
    if not key:
        return 503, json.dumps({"error": "no_key", "hint": str(key_path())}).encode(), False
    with _lock:  # 同時に来ても、1本ずつ間をあけて投げる
        wait = MIN_GAP - (time.time() - _last[0])
        if wait > 0:
            time.sleep(wait)
        req = urllib.request.Request(f"{UPSTREAM}{api}?{qs}", headers={
            "Ocp-Apim-Subscription-Key": key, "Accept-Encoding": "gzip", "User-Agent": "tochi-kioku-karte-local/1"})
        try:
            with urllib.request.urlopen(req, timeout=40) as r:
                body, status = r.read(), r.status
                if "gzip" in (r.headers.get("Content-Encoding") or "").lower():
                    body = gzip.decompress(body)
        except urllib.error.HTTPError as e:
            body, status = e.read(), e.code
            if "gzip" in (e.headers.get("Content-Encoding") or "").lower():
                try:
                    body = gzip.decompress(body)
                except OSError:
                    pass
        except (urllib.error.URLError, TimeoutError) as e:
            _last[0] = time.time()
            log(f"{api}?{qs}\tERR {type(e).__name__}")
            return 502, json.dumps({"error": "upstream", "detail": type(e).__name__}).encode(), False
        _last[0] = time.time()
    log(f"{api}?{qs}\t{status}\t{len(body)}B")
    if status == 404 and api == "XIT001":  # 該当なしは404で返る（API操作説明 Q.8）
        status, body = 200, b'{"status":"OK","data":[]}'
    if api in TILE_APIS and status in (200, 204) and not body.strip():  # 何もないタイル
        status, body = 200, b'{"type":"FeatureCollection","features":[]}'
    if status == 200:
        try:
            json.loads(body)
        except ValueError:
            return 502, json.dumps({"error": "not_json"}).encode(), False
        cp.parent.mkdir(parents=True, exist_ok=True)
        cp.write_bytes(body)
    return status, body, False


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(DOCS), **kw)

    def log_message(self, fmt, *args):  # 配信の記録は端末に短く
        if "/lib/" in (self.path or ""):
            return
        super().log_message(fmt, *args)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def _json(self, status: int, body: bytes, extra: dict[str, str] | None = None):
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        u = urllib.parse.urlsplit(self.path)
        if not u.path.startswith("/lib/"):
            return super().do_GET()
        api = u.path[len("/lib/"):]
        if api == "ping":
            return self._json(200, json.dumps({"ok": bool(read_key())}).encode())
        rules = ALLOW.get(api)
        if not rules:
            return self._json(404, b'{"error":"unknown_api"}')
        raw = urllib.parse.parse_qs(u.query)
        params = {}
        for k, pat in rules.items():
            v = (raw.get(k) or [None])[0]
            if v is None:
                continue
            if not re.match(pat, v):
                return self._json(400, json.dumps({"error": "bad_param", "param": k}).encode())
            params[k] = v
        status, body, hit = fetch(api, params)
        self._json(status, body, {"X-Cache": "hit" if hit else "miss"})


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--port", type=int, default=8788)
    a = ap.parse_args()
    has = "あり" if read_key() else f"なし（{key_path()} に置いてください）"
    print(f"キー: {has}")
    print(f"開く: http://127.0.0.1:{a.port}/zenkoku/")
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", a.port), Handler)  # 手元だけ。外からは届かない
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
