"""Project LINKS（一般旅客自動車運送事業関連データ）から事業者の行を探す。

2025年度版は事業者が番号で伏せられ、数字も幅で出ているため、とさでん交通の行は見つからない（12/12 確認）。
その場合、画面の「人数の目安」は出さず、meta.json にその理由を書く。
"""

from __future__ import annotations

import csv

DAYS_PER_YEAR = {"weekday": 245, "saturday": 50, "holiday": 70}
LINKS_NOTE = ("Project LINKS の一般旅客自動車運送事業関連データ（2025年度）は、事業者が番号で伏せられ、"
              "数字も幅で公開されているため、とさでん交通の乗客数の目安には使えませんでした。")


def operator_rows(csv_path: str, operator: str) -> list[dict[str, str]]:
    with open(csv_path, encoding="utf-8-sig", newline="") as f:
        return [row for row in csv.DictReader(f) if any(operator in (v or "") for v in row.values())]


def annual_trips(patterns) -> int:
    return sum(p.trips_per_day.get(k, 0) * d for p in patterns for k, d in DAYS_PER_YEAR.items())
