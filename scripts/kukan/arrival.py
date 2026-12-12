"""津波の到達時間（B）：国の市町村別一覧表の「①〜⑪の最短時間」。

キーは N03 の郡名＋市区町村名（市は郡名なし）。値は分。
海岸で津波高が +1m になるまでの一番早い時間なので、陸の区間に当てると安全側になる。
"""

ARRIVAL_SOURCE = (
    "内閣府 南海トラフの巨大地震モデル・被害想定手法検討会（令和7年3月）"
    "市町村別一覧表「市町村別 津波到達時間（津波高+1m）」①〜⑪の最短時間"
)
ARRIVAL_URL = "https://www.bousai.go.jp/jishin/nankai/kento_wg/pdf/ichiran.pdf"

ARRIVAL_MIN: dict[str, int] = {
    "高知市": 10,
    "室戸市": 3,
    "安芸市": 7,
    "南国市": 11,
    "土佐市": 9,
    "須崎市": 8,
    "宿毛市": 5,
    "土佐清水市": 4,
    "四万十市": 7,
    "香南市": 10,
    "安芸郡東洋町": 3,
    "安芸郡奈半利町": 5,
    "安芸郡田野町": 8,
    "安芸郡安田町": 7,
    "安芸郡芸西村": 10,
    "高岡郡中土佐町": 9,
    "高岡郡四万十町": 7,
    "幡多郡大月町": 7,
    "幡多郡黒潮町": 7,
}


def arrival_for(muni_key: str | None) -> int | None:
    if muni_key is None:
        return None
    return ARRIVAL_MIN.get(muni_key)
