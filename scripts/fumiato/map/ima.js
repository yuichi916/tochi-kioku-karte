// 今走っているバスの場所（GTFS-RT の車両位置。とさでん交通、CC BY 4.0、鍵のいらない公開版）を読む。路面電車の分は、データが無い
// 遅れは、届く「遅れの数字」ではなく、バスの場所から出す（Core.spots）。12/20 の記録では、場所から出すほうがよく当たった
const Ima = (() => {
  const URL = 'https://api-public.odpt.org/api/v4/gtfs/realtime/odpt_TosadenTraffic_Regularbus_vehicle', OLD = 180, KEEP = 25, MISS = 5; // OLD：これより古い知らせ（秒）は使わない。KEEP：続けて聞かれたら、前の答えを使う。MISS：読めなかった時は、この秒数だけ待って読み直す（12/21 朝、はじめの1回が読めず、25秒そのままだった）
  function* fields(b, i = 0, end = b.length) { // [番号, 数か、はじめと終わり]。とちゅうで切れていたら、止める
    const num = () => { let v = 0, m = 1; for (let c = 0; c < 10; c++) { if (i >= end) throw Error('とちゅうで切れています'); const q = b[i++]; v += (q & 127) * m; if (q < 128) return v; m *= 128 } throw Error('数が長すぎます') };
    while (i < end) { const t = num(), k = Math.floor(t / 8), w = t % 8; if (w == 0) { yield [k, num()]; continue } const n = w == 2 ? num() : w == 5 ? 4 : w == 1 ? 8 : -1; if (n < 0 || !k || i + n > end) throw Error('読めない形です'); i += n; yield [k, [i - n, i]] }
  }
  function read(b) { // → { ts：届いた時刻, buses：[{ trip, lat, lon, seq：さいごに通った停留所の番号, ts }] }
    const V = new DataView(b.buffer, b.byteOffset, b.byteLength), T = new TextDecoder, all = r => Object.fromEntries(fields(b, ...r)), buses = []; let ts = 0, head = false;
    for (const [k, r] of fields(b)) {
      if (k == 1) { ts = all(r)[3] || 0; head = true } if (k != 2) continue; const v = all(r)[4]; if (!v) continue; const q = all(v), t = q[1] && all(q[1])[1], p = q[2] && all(q[2]); if (!t || !p || !p[1] || !p[2]) continue;
      buses.push({ trip: T.decode(b.subarray(...t)), lat: V.getFloat32(p[1][0], true), lon: V.getFloat32(p[2][0], true), seq: q[3] || 0, ts: q[5] || 0 })
    } if (!head) throw Error('読めない形です'); return { ts, buses }
  }
  let last = null, wait = null; // last：{ at：読んだ時, feed：読めなければ null }
  // 今のバス。読めない時・古い時は null（その時は、ふだんの遅れ方だけで計算する）
  function get() {
    if (last && Date.now() - last.at < (last.feed ? KEEP : MISS) * 1000 && Date.now() >= last.at) return Promise.resolve(last.feed); if (wait) return wait;
    const stop = new AbortController, tm = setTimeout(() => stop.abort(), 2500);
    return wait = fetch(URL, { signal: stop.signal, cache: 'no-store', referrerPolicy: 'no-referrer' }).then(async r => { if (!r.ok) throw Error(r.status); const f = read(new Uint8Array(await r.arrayBuffer())); return Math.abs(Date.now() / 1000 - f.ts) < OLD ? f : null }).catch(() => null).then(feed => { clearTimeout(tm); wait = null; last = { at: Date.now(), feed }; return feed })
  }
  return { URL, read, get };
})();
if (typeof module != 'undefined') module.exports = Ima;
