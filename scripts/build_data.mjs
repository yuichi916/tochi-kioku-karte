// DoboX のCSVをアプリ用の軽量JSONに変換する
// 使い方: node scripts/build_data.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const raw = (f) => fs.readFileSync(path.join(root, 'data_raw', f), 'utf8').replace(/^﻿/, '');
const outDir = path.join(root, 'docs', 'data');
fs.mkdirSync(outDir, { recursive: true });

function parseCSV(text) {
  const rows = [];
  let row = [], field = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else q = false; }
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some((v) => v !== '')) rows.push(row);
      row = [];
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  const head = rows.shift().map((h) => h.replace(/[\s"]/g, ''));
  return rows.map((r) => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? '').trim()])));
}

const num = (v) => { const n = parseFloat(String(v).replace(/[^\d.\-]/g, '')); return Number.isFinite(n) ? n : null; };
const r5 = (v) => Math.round(v * 1e5) / 1e5;
// 広島県のおおよその範囲で座標を検査
const inHiroshima = (lat, lon) => lat > 33.9 && lat < 35.2 && lon > 131.9 && lon < 133.6;

const ERA = { 明治: 1867, 大正: 1911, 昭和: 1925, 平成: 1988, 令和: 2018 };
function yearOf(s) {
  const m = s.match(/(明治|大正|昭和|平成|令和)\s*(元|\d{1,2})\s*年/);
  if (m) return ERA[m[1]] + (m[2] === '元' ? 1 : parseInt(m[2], 10));
  const w = s.match(/(18|19|20)\d{2}(?=年)/);
  return w ? parseInt(w[0], 10) : null;
}

const stats = {};
function write(name, list) {
  fs.writeFileSync(path.join(outDir, name + '.json'), JSON.stringify(list));
  stats[name] = list.length;
}

// 1. 過去に発生した災害情報（砂防課）
{
  const rows = parseCSV(raw('disasters.csv'));
  const list = [];
  for (const r of rows) {
    const lat = num(r['緯度']), lon = num(r['経度']);
    if (lat == null || lon == null || !inHiroshima(lat, lon)) continue;
    const title = r['タイトル'].replace(/\?/g, '');
    // 災害そのものの記録(d)か、砂防えん堤・砂留・訓練など対策や伝承の記録(m)か
    const measure = /対策|堰堤|えん堤|砂留|土木施設|砂防施設|訓練|記録集|保全活動|竣工/.test(title + ' ' + r['タグ'])
      && !/被災|災害状況|被害状況|崩壊状況|土石流発生/.test(title);
    list.push({
      k: measure ? 'm' : 'd',
      t: title,
      c: r['コメント'].slice(0, 220),
      m: r['所在地市区町'],
      g: r['タグ'],
      y: yearOf(title + ' ' + r['タグ']),
      la: r5(lat), lo: r5(lon),
      u: r['InfoURL'],
    });
  }
  write('disasters', list);
}

// 2. ため池基本情報（防災重点ため池）
{
  const rows = parseCSV(raw('tameike.csv'));
  const list = [];
  for (const r of rows) {
    const lat = num(r['緯度']), lon = num(r['経度']);
    if (lat == null || lon == null || !inHiroshima(lat, lon)) continue;
    list.push({
      n: r['ため池名称'],
      h: num(r['堤高（m）']),
      v: num(r['貯水量（千m3）']),
      m: r['所管市町'],
      la: r5(lat), lo: r5(lon),
      p: r['PDF1'] || '',
    });
  }
  write('tameike', list);
}

// 3. 県内のカメラ情報
{
  const rows = parseCSV(raw('cameras.csv'));
  const list = [];
  for (const r of rows) {
    const lat = num(r['緯度']), lon = num(r['経度']);
    if (lat == null || lon == null || !inHiroshima(lat, lon)) continue;
    list.push({ n: r['カメラ名'], a: r['住所'], w: r['路河川名等'], k: r['管理区分'], la: r5(lat), lo: r5(lon), u: r['公開URL'] });
  }
  write('cameras', list);
}

// 4. 非常用電話（特設公衆電話）位置情報：避難所になる施設に置かれている
{
  const rows = parseCSV(raw('phones.csv'));
  const list = [];
  for (const r of rows) {
    const lat = num(r['緯度世界']), lon = num(r['経度世界']);
    if (lat == null || lon == null || !inHiroshima(lat, lon)) continue;
    list.push({ n: r['建物名'], p: r['利用場所'], q: num(r['設置台数']), a: r['住所'].replace(/^〒\d{3}-\d{4}\s*/, ''), la: r5(lat), lo: r5(lon) });
  }
  write('phones', list);
}

const years = JSON.parse(fs.readFileSync(path.join(outDir, 'disasters.json'))).map((d) => d.y).filter(Boolean);
console.log(stats, 'disaster years:', Math.min(...years), '-', Math.max(...years), 'with year:', years.length);
