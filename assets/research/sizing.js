/* Monte Carlo on synthetic data: Kelly fraction, drawdowns, and two kinds of kill switch.
   Every number on this page is a model output from a seeded simulation, not a trading result. */
(function () {
  const N = 1200, T = 1500, CHANGE = 500, P_AFTER = 0.48, STEP = 10;
  const rnd = R.rng(20261129), U = new Float32Array(N * T);
  for (let i = 0; i < U.length; i++) U[i] = rnd();
  const $ = (id) => document.getElementById(id);
  const S = { k: 0.5, p: 0.55, h: 5, dd: 0.5, scen: 'decay', ctl: 'cusum' };

  function simulate(o) {
    const fstar = Math.max(0, 2 * o.p - 1), f = o.k * fstar;
    const winInc = Math.log(0.5 / o.p), lossInc = Math.log(0.5 / (1 - o.p));
    const useDD = o.ctl === 'dd' || o.ctl === 'both', useCU = o.ctl === 'cusum' || o.ctl === 'both';
    const cols = Math.floor(T / STEP) + 1, logW = new Float32Array(N * cols);
    const maxDD = new Float32Array(N), haltAt = new Int32Array(N).fill(-1), sample = [];
    for (let n = 0; n < N; n++) {
      let lw = 0, peak = 0, md = 0, s = 0, halted = false;
      logW[n * cols] = 0;
      const keep = n < 14 ? [0] : null;
      for (let t = 0; t < T; t++) {
        if (!halted) {
          const p = o.scen === 'decay' && t >= CHANGE ? P_AFTER : o.p;
          const win = U[n * T + t] < p;
          lw += Math.log(win ? 1 + f : Math.max(1e-9, 1 - f));
          if (lw > peak) peak = lw;
          const dd = 1 - Math.exp(lw - peak); if (dd > md) md = dd;
          s = Math.max(0, s + (win ? winInc : lossInc));
          if ((useDD && dd >= o.dd) || (useCU && s >= o.h)) { halted = true; haltAt[n] = t + 1; }
        }
        if ((t + 1) % STEP === 0) logW[n * cols + (t + 1) / STEP] = lw;
        if (keep && (t + 1) % 5 === 0) keep.push(lw);
      }
      maxDD[n] = md; if (keep) sample.push(keep);
    }
    // percentile bands per column
    const q = [0.05, 0.25, 0.5, 0.75, 0.95].map(() => new Float32Array(cols)), col = new Float32Array(N);
    for (let c = 0; c < cols; c++) {
      for (let n = 0; n < N; n++) col[n] = logW[n * cols + c];
      col.sort();
      [0.05, 0.25, 0.5, 0.75, 0.95].forEach((pp, i) => (q[i][c] = col[Math.floor(pp * (N - 1))]));
    }
    const fin = Array.from({ length: N }, (_, n) => logW[n * cols + cols - 1]).sort((a, b) => a - b);
    const halts = Array.from(haltAt).filter((v) => v > 0);
    const early = halts.filter((v) => v <= CHANGE).length, late = halts.filter((v) => v > CHANGE).map((v) => v - CHANGE).sort((a, b) => a - b);
    return { f, fstar, q, cols, sample, maxDD, fin, halted: halts.length, early, lateMed: late.length ? late[Math.floor(late.length / 2)] : null, lateN: late.length,
      p50dd: Array.from(maxDD).sort((a, b) => a - b)[Math.floor(N / 2)], medFin: fin[Math.floor(N / 2)], p05Fin: fin[Math.floor(0.05 * N)] };
  }
  const idx = (lw) => 100 * Math.exp(lw);
  const fmtIdx = (v) => (v >= 1000 ? Math.round(v).toLocaleString() : v >= 10 ? v.toFixed(0) : v.toFixed(1));

  function fan(r, base) {
    const svg = $('fan');
    const all = [...r.q[0], ...r.q[4], ...base.q[0], ...base.q[4]];
    let lo = Math.floor(Math.min(...all) / Math.LN10 + 2) - 0.0, hi = Math.ceil(Math.max(...all) / Math.LN10 + 2);
    lo = Math.max(lo, -1); hi = Math.min(Math.max(hi, 3), 7);
    const yt = []; for (let v = Math.ceil(lo); v <= hi; v++) yt.push(v);
    const f = R.frame(svg, { x: [0, T], y: [lo, hi], m: { l: 60, r: 70, t: 18, b: 40 }, yt, yf: (v) => (10 ** v).toLocaleString(), xt: [0, 250, 500, 750, 1000, 1250, 1500], xl: 'bets' });
    const Y = (lw) => f.Y(Math.max(lo, Math.min(hi, lw / Math.LN10 + 2)));
    const xs = Array.from({ length: r.cols }, (_, c) => f.X(c * STEP));
    if (S.scen === 'decay') {
      R.s('rect', { x: f.X(CHANGE), y: f.m.t, width: f.X(T) - f.X(CHANGE), height: f.H - f.m.t - f.m.b, fill: 'rgba(158,42,58,0.10)' }, svg);
      R.s('line', { x1: f.X(CHANGE), x2: f.X(CHANGE), y1: f.m.t, y2: f.H - f.m.b, stroke: 'rgba(228,183,190,0.55)', 'stroke-dasharray': '3 4' }, svg);
      const t = R.s('text', { x: f.X(CHANGE) + 8, y: f.m.t + 14, fill: '#E4B7BE' }, svg); t.textContent = `edge disappears (synthetic win probability ${S.p.toFixed(2)} → ${P_AFTER.toFixed(2)})`;
    }
    R.s('line', { x1: f.X(0), x2: f.X(T), y1: Y(0), y2: Y(0), stroke: 'rgba(244,240,230,0.25)' }, svg);
    // baseline median (no controls) as a ghost
    if (S.ctl !== 'none') R.s('path', { d: R.path(Array.from(base.q[2], (v, c) => [xs[c], Y(v)])), fill: 'none', stroke: 'rgba(244,240,230,0.45)', 'stroke-dasharray': '5 4', 'stroke-width': 1.3 }, svg);
    const band = (a, b, op) => R.s('path', { d: R.path([...Array.from(a, (v, c) => [xs[c], Y(v)]), ...Array.from(b, (v, c) => [xs[c], Y(v)]).reverse()]) + 'Z', fill: `rgba(240,122,95,${op})` }, svg);
    band(r.q[0], r.q[4], 0.13); band(r.q[1], r.q[3], 0.22);
    r.sample.forEach((p, j) => R.s('path', { d: R.path(p.map((v, i) => [f.X(i * 5), Y(v)])), fill: 'none', stroke: j % 2 ? 'rgba(158,211,220,0.38)' : 'rgba(244,240,230,0.22)', 'stroke-width': 0.8 }, svg));
    R.s('path', { d: R.path(Array.from(r.q[2], (v, c) => [xs[c], Y(v)])), fill: 'none', stroke: '#F07A5F', 'stroke-width': 2.4 }, svg);
    const lab = (v, txt, col) => { const t = R.s('text', { x: f.X(T) + 6, y: Y(v) + 4, fill: col }, svg); t.textContent = txt; };
    lab(r.q[2][r.cols - 1], 'median', '#F07A5F'); lab(r.q[4][r.cols - 1], '95th', '#c9a39a'); lab(r.q[0][r.cols - 1], '5th', '#c9a39a');
    const t = R.s('text', { x: 16, y: f.Y((lo + hi) / 2), transform: `rotate(-90 16 ${f.Y((lo + hi) / 2)})`, 'text-anchor': 'middle' }, svg); t.textContent = 'bankroll index, start = 100 (log)';
  }

  function growth() {
    const svg = $('growth'), p = S.p, fs = 2 * p - 1;
    const g = (k) => { const f = k * fs; return f >= 1 ? -1 : p * Math.log(1 + f) + (1 - p) * Math.log(1 - f); };
    const ks = Array.from({ length: 121 }, (_, i) => i * 2.4 / 120), gs = ks.map(g), gmax = g(1);
    const f = R.frame(svg, { x: [0, 2.4], y: [-0.4, 1.1], yt: [0, 0.5, 1], yf: (v) => Math.round(v * 100) + '%', xt: [0, 0.5, 1, 1.5, 2], xf: (v) => v + '×', xl: 'fraction of Kelly' });
    R.s('line', { x1: f.X(0), x2: f.X(2.4), y1: f.Y(0), y2: f.Y(0), stroke: 'rgba(244,240,230,0.3)' }, svg);
    R.s('path', { d: R.path(ks.map((k, i) => [f.X(k), f.Y(Math.max(-0.4, gs[i] / gmax))])), fill: 'none', stroke: '#9ED3DC', 'stroke-width': 2 }, svg);
    const gv = g(S.k) / gmax;
    R.s('line', { x1: f.X(S.k), x2: f.X(S.k), y1: f.Y(0), y2: f.Y(Math.max(-0.4, gv)), stroke: '#F07A5F', 'stroke-dasharray': '2 3' }, svg);
    R.s('circle', { cx: f.X(S.k), cy: f.Y(Math.max(-0.4, gv)), r: 5, fill: '#F07A5F' }, svg);
    const t = R.s('text', { x: f.X(S.k) + 9, y: f.Y(Math.max(-0.4, gv)) - 8, fill: '#F4F0E6' }, svg);
    t.textContent = `${S.k.toFixed(2)}× Kelly → ${Math.round(gv * 100)}% of max growth`;
  }

  function ddHist(r, base) {
    const svg = $('dd'), B = 20;
    const h = (arr) => { const c = new Array(B).fill(0); arr.forEach((v) => c[Math.min(B - 1, Math.floor(v * B))]++); return c.map((x) => x / arr.length); };
    const a = h(r.maxDD), b = h(base.maxDD), mx = Math.max(...a, ...b);
    const f = R.frame(svg, { x: [0, 1], y: [0, mx * 1.08], yt: [], xt: [0, 0.25, 0.5, 0.75, 1], xf: (v) => Math.round(v * 100) + '%', xl: 'worst peak-to-trough drawdown', m: { l: 14 } });
    const w = (f.X(1 / B) - f.X(0));
    b.forEach((v, i) => R.s('rect', { x: f.X(i / B) + 1, width: w - 2, y: f.Y(v), height: f.Y(0) - f.Y(v), fill: 'rgba(244,240,230,0.12)', rx: 2 }, svg));
    a.forEach((v, i) => R.s('rect', { x: f.X(i / B) + w * 0.22, width: w * 0.56, y: f.Y(v), height: f.Y(0) - f.Y(v), fill: '#F07A5F', 'fill-opacity': 0.85, rx: 2 }, svg));
  }

  function readouts(r, base) {
    const set = (id, v) => ($(id).textContent = v);
    set('ro-f', (r.f * 100).toFixed(1) + '%');
    set('ro-med', fmtIdx(idx(r.medFin))); set('ro-med-b', fmtIdx(idx(base.medFin)));
    set('ro-p5', fmtIdx(idx(r.p05Fin))); set('ro-p5-b', fmtIdx(idx(base.p05Fin)));
    set('ro-dd', Math.round(r.p50dd * 100) + '%'); set('ro-dd-b', Math.round(base.p50dd * 100) + '%');
    set('ro-halt', S.ctl === 'none' ? '—' : Math.round((100 * r.halted) / N) + '%');
    set('ro-early', S.ctl === 'none' ? '—' : Math.round((100 * (S.scen === 'stable' ? r.halted : r.early)) / N) + '%');
    set('ro-late', S.ctl === 'none' || S.scen !== 'decay' || r.lateMed == null ? '—' : r.lateMed + ' bets');
  }

  let pend = 0;
  function run() {
    cancelAnimationFrame(pend);
    pend = requestAnimationFrame(() => {
      const r = simulate(S), base = S.ctl === 'none' ? r : simulate(Object.assign({}, S, { ctl: 'none' }));
      fan(r, base); growth(); ddHist(r, base); readouts(r, base);
    });
  }
  const bind = (id, key, fmt) => { const el = $(id), out = $(id + '-o'); const up = () => { S[key] = parseFloat(el.value); out.textContent = fmt(S[key]); run(); }; el.addEventListener('input', up); out.textContent = fmt(S[key]); };
  bind('s-k', 'k', (v) => v.toFixed(2) + '× Kelly');
  bind('s-p', 'p', (v) => v.toFixed(3));
  bind('s-h', 'h', (v) => v.toFixed(1));
  bind('s-dd', 'dd', (v) => Math.round(v * 100) + '% from peak');
  R.seg($('seg-scen'), (v) => { S.scen = v; run(); });
  R.seg($('seg-ctl'), (v) => { S.ctl = v; run(); });
  run(); addEventListener('resize', run);
})();
