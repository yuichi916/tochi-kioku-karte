// 計算係。画面を止めないように、別の場所で動かす
let N; const base = [null, null, null];
onmessage = ({ data: m }) => {
  if (m.load) { N = Core.day(Core.load(m.load.net, m.load.roads, m.load.delays), m.load.date); postMessage({ ready: 1 }); return }
  for (const kind of m.kinds) {
    const b = m.holds && base[kind], r = Core.crowd(N, { o: m.o, d: m.d, t0: m.t0, kind, holds: m.holds, jit: m.jit, ...(b ? { keep: b.people.map(p => p.plan), plans: b.plans } : {}) });
    if (r && !m.holds && !m.live) base[kind] = r; postMessage({ id: m.id, tag: m.tag, kind, r: r && { ...r, plans: null } })
  }
};
