/* Note 06: how a backtest lies. Part 1 runs in your browser on seeded synthetic noise, so every rule's true
   Sharpe ratio is zero. Part 2 reads precomputed results for textbook rules on public BTC and S&P 500 data.
   Illustration only, not Jake's strategies, not trading results. */
(async function () {
  const $ = (id) => document.getElementById(id);
  if (!$('bt-best')) return;
  const EMC = 0.5772156649, ANN = 252, WARM = 250, T = 1008, IS = 504, NMAX = 1000, S = 12;
  // --- normal distribution helpers
  const ncdf = (x) => { const t = 1 / (1 + 0.2316419 * Math.abs(x)), d = 0.3989422804 * Math.exp(-x * x / 2);
    const p = d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429)))); return x > 0 ? 1 - p : p; };
  const ninv = (p) => { // Acklam's rational approximation
    const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239],
      b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572],
      c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783],
      d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
    const pl = 0.02425; let q, r;
    if (p < pl) { q = Math.sqrt(-2 * Math.log(p)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    if (p > 1 - pl) { q = Math.sqrt(-2 * Math.log(1 - p)); return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    q = p - 0.5; r = q * q; return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  };
  const expMax = (sd, N) => (N < 2 ? 0 : sd * ((1 - EMC) * ninv(1 - 1 / N) + EMC * ninv(1 - 1 / (N * Math.E))));
  const dsr = (sr, sr0, n, sk, ku) => ncdf((sr - sr0) * Math.sqrt(n - 1) / Math.sqrt(Math.max(1e-9, 1 - sk * sr + (ku - 1) / 4 * sr * sr)));
  const stats = (x, a, b) => { let s = 0, s2 = 0; for (let i = a; i < b; i++) { s += x[i]; s2 += x[i] * x[i]; } const n = b - a, m = s / n, v = s2 / n - m * m; return { m, sd: Math.sqrt(Math.max(v, 1e-18)), n }; };
  const sharpe = (x, a, b) => { const s = stats(x, a, b); return s.m / s.sd; };
  const moments = (x, a, b) => { const { m, sd, n } = stats(x, a, b); let s3 = 0, s4 = 0; for (let i = a; i < b; i++) { const z = (x[i] - m) / sd; s3 += z * z * z; s4 += z * z * z * z; } return [s3 / n, s4 / n]; };
  const fmt = (v, d = 2) => (v < 0 ? '−' : '') + Math.abs(v).toFixed(d);

  // --- Part 1: synthetic noise and random rules
  let seed = 20261129, N = 200, W = null;
  async function build(sd) {
    const r = R.rng(sd), L = WARM + T;
    const gauss = () => { let u = 0, v = 0; while (!u) u = r(); while (!v) v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
    // GARCH(1,1) volatility with Student-t (5 df) shocks, zero mean: no rule has a real edge
    const ret = new Float64Array(L), px = new Float64Array(L + 1); px[0] = 100; let h = 1e-4;
    for (let t = 0; t < L; t++) {
      let chi = 0; for (let k = 0; k < 5; k++) { const g = gauss(); chi += g * g; }
      const z = gauss() / Math.sqrt(chi / 5) / Math.sqrt(5 / 3);
      const e = Math.sqrt(h) * z; ret[t] = e; px[t + 1] = px[t] * Math.exp(e);
      h = 0.000002 + 0.08 * e * e + 0.9 * h;
    }
    const cs = new Float64Array(L + 2); for (let t = 0; t <= L; t++) cs[t + 1] = cs[t] + px[t];
    const ma = (t, n) => (cs[t + 1] - cs[t + 1 - n]) / n;            // mean of px[t-n+1..t]
    const rules = [], R1 = new Array(NMAX);
    for (let j = 0; j < NMAX; j++) {
      const u = r(), flip = r() < 0.5 ? -1 : 1, out = new Float64Array(T);
      let name, sig;
      if (u < 0.6) { // random filter on recent returns: sign of a weighted sum of the last K daily returns
        const K = 1 + Math.floor(r() * 20), w = Array.from({ length: K }, () => gauss());
        name = `${K}-lag return filter`; sig = (t) => { let z = 0; for (let k = 0; k < K; k++) z += w[k] * ret[t - 1 - k]; return z >= 0 ? 1 : -1; };
      } else if (u < 0.75) { const f = 2 + Math.floor(r() * 48), s = f + 5 + Math.floor(r() * (200 - f)); name = `MA ${f}/${s}`; sig = (t) => (ma(t, f) > ma(t, s) ? 1 : -1); }
      else if (u < 0.9) { const l = 5 + Math.floor(r() * 245); name = `${l}-day momentum`; sig = (t) => (px[t] > px[t - l] ? 1 : -1); }
      else { const n = 10 + Math.floor(r() * 110), m = 5 + Math.floor(r() * (n - 4)); name = `Donchian ${n}/${m}`; let st = 1;
        sig = (t) => { let hi = -1e9, lo = 1e9; for (let k = t - n; k < t; k++) hi = Math.max(hi, px[k]); for (let k = t - m; k < t; k++) lo = Math.min(lo, px[k]); if (px[t] > hi) st = 1; else if (px[t] < lo) st = -1; return st; }; }
      if (flip < 0) name += ', faded';
      // position decided at close of day t (price px[t]), earns return ret[t] (px[t] -> px[t+1])
      for (let i = 0; i < T; i++) { const t = WARM + i; out[i] = flip * sig(t) * ret[t]; }
      R1[j] = out; rules.push(name);
      if (j % 50 === 49) await new Promise((res) => setTimeout(res, 0));
    }
    const isS = Float64Array.from(R1, (x) => sharpe(x, 0, IS)), ooS = Float64Array.from(R1, (x) => sharpe(x, IS, T));
    // per-block sums for CSCV
    const bl = Array.from({ length: S }, (_, k) => [Math.floor(k * T / S), Math.floor((k + 1) * T / S)]);
    const b1 = R1.map((x) => bl.map(([a, b]) => { let s = 0; for (let i = a; i < b; i++) s += x[i]; return s; }));
    const b2 = R1.map((x) => bl.map(([a, b]) => { let s = 0; for (let i = a; i < b; i++) s += x[i] * x[i]; return s; }));
    return { R1, rules, isS, ooS, b1, b2, bl };
  }
  const combos = (() => { const out = []; const rec = (st, acc) => { if (acc.length === S / 2) { out.push(acc.slice()); return; } for (let k = st; k < S; k++) { acc.push(k); rec(k + 1, acc); acc.pop(); } }; rec(0, []); return out; })();
  let pboJob = 0;
  async function pbo(n) {
    const job = ++pboJob, w = W, res = [];
    const srOf = (j, set) => { let s = 0, s2 = 0, m = 0; for (const k of set) { s += w.b1[j][k]; s2 += w.b2[j][k]; m += w.bl[k][1] - w.bl[k][0]; } const mu = s / m; return mu / Math.sqrt(Math.max(s2 / m - mu * mu, 1e-18)); };
    for (let c = 0; c < combos.length; c++) {
      const J = combos[c], K = []; for (let k = 0; k < S; k++) if (!J.includes(k)) K.push(k);
      let best = 0, bv = -1e9; const oo = new Float64Array(n);
      for (let j = 0; j < n; j++) { const v = srOf(j, J); if (v > bv) { bv = v; best = j; } oo[j] = srOf(j, K); }
      let below = 0; for (let j = 0; j < n; j++) if (oo[j] < oo[best]) below++;
      const om = (below + 1) / (n + 1); res.push(Math.log(om / (1 - om)));
      if (c % 60 === 59) { await new Promise((r) => setTimeout(r, 0)); if (job !== pboJob) return null; }
    }
    return res.filter((l) => l <= 0).length / res.length;
  }
  function drawCurve() {
    const svg = $('bt-curve'), isA = W.isS, ooA = W.ooS, k = Math.sqrt(ANN);
    let best = -1e9, bi = 0; const runB = [], runO = [];
    for (let j = 0; j < NMAX; j++) { if (isA[j] > best) { best = isA[j]; bi = j; } runB.push(best * k); runO.push(ooA[bi] * k); }
    let m = 0, v = 0; for (let j = 0; j < NMAX; j++) m += isA[j]; m /= NMAX; for (let j = 0; j < NMAX; j++) v += (isA[j] - m) ** 2; const sd = Math.sqrt(v / (NMAX - 1));
    const lx = (n) => Math.log10(n);
    const f = R.frame(svg, { x: [0, 3], y: [-1.5, 3.5], yt: [-1, 0, 1, 2, 3], yf: (y) => fmt(y, 0), xt: [0, 1, 2, 3], xf: (x) => [1, 10, 100, '1,000'][x], xl: 'rules tried (log scale)', m: { l: 40, r: 16, t: 16, b: 32 } });
    R.s('line', { x1: f.X(0), x2: f.X(3), y1: f.Y(0), y2: f.Y(0), stroke: 'rgba(244,240,230,0.35)' }, svg);
    const th = []; for (let n = 2; n <= NMAX; n = Math.ceil(n * 1.08)) th.push([f.X(lx(n)), f.Y(expMax(sd, n) * k)]);
    R.s('path', { d: R.path(th), fill: 'none', stroke: 'rgba(244,240,230,0.75)', 'stroke-dasharray': '5 4', 'stroke-width': 1.6 }, svg);
    R.s('path', { d: R.path(runO.map((y, j) => [f.X(lx(j + 1)), f.Y(Math.max(-1.5, y))])), fill: 'none', stroke: '#9ED3DC', 'stroke-width': 1.8 }, svg);
    R.s('path', { d: R.path(runB.map((y, j) => [f.X(lx(j + 1)), f.Y(y)])), fill: 'none', stroke: '#F07A5F', 'stroke-width': 2.4 }, svg);
    const x = f.X(lx(N)); R.s('line', { x1: x, x2: x, y1: f.m.t, y2: f.H - f.m.b, stroke: 'rgba(244,240,230,0.4)' }, svg);
    R.s('circle', { cx: x, cy: f.Y(runB[N - 1]), r: 5, fill: '#F07A5F' }, svg); R.s('circle', { cx: x, cy: f.Y(Math.max(-1.5, runO[N - 1])), r: 4.5, fill: '#9ED3DC' }, svg);
    const t1 = R.s('text', { x: f.X(0.05), y: f.Y(3.2), fill: '#F4F0E6' }, svg); t1.textContent = '↑ annualised Sharpe ratio';
    return { sd, bestIdx: (() => { let b = 0; for (let j = 1; j < N; j++) if (isA[j] > isA[b]) b = j; return b; })() };
  }
  function drawScatter(bi) {
    const svg = $('bt-scatter'), k = Math.sqrt(ANN);
    const f = R.frame(svg, { x: [-3, 3.5], y: [-3, 3.5], yt: [-2, 0, 2], xt: [-2, 0, 2], xl: 'in-sample Sharpe →' });
    R.s('line', { x1: f.X(-3), y1: f.Y(-3), x2: f.X(3.5), y2: f.Y(3.5), stroke: 'rgba(244,240,230,0.25)', 'stroke-dasharray': '3 4' }, svg);
    R.s('line', { x1: f.X(-3), x2: f.X(3.5), y1: f.Y(0), y2: f.Y(0), stroke: 'rgba(244,240,230,0.2)' }, svg);
    const yl = R.s('text', { x: f.m.l + 4, y: f.m.t + 10 }, svg); yl.textContent = '↑ out-of-sample';
    for (let j = 0; j < N; j++) if (j !== bi) R.s('circle', { cx: f.X(W.isS[j] * k), cy: f.Y(Math.max(-3, Math.min(3.5, W.ooS[j] * k))), r: 2.4, fill: 'rgba(158,211,220,0.45)' }, svg);
    R.s('circle', { cx: f.X(W.isS[bi] * k), cy: f.Y(W.ooS[bi] * k), r: 6, fill: '#F07A5F', stroke: '#0E0F13' }, svg);
  }
  function drawEquity(bi) {
    const svg = $('bt-eq'), x = W.R1[bi]; let c = 0; const pts = [0]; for (let i = 0; i < T; i++) { c += x[i]; pts.push(c); }
    const lo = Math.min(...pts), hi = Math.max(...pts), pad = (hi - lo) * 0.1 + 0.01;
    const f = R.frame(svg, { x: [0, T], y: [lo - pad, hi + pad], yt: [0], yf: () => '0%', xt: [0, IS], xf: (v) => (v === 0 ? 'day 0' : 'day 504'), xl: 'day 1,008' });
    R.s('rect', { x: f.X(IS), y: f.m.t, width: f.X(T) - f.X(IS), height: f.H - f.m.t - f.m.b, fill: 'rgba(158,211,220,0.06)' }, svg);
    R.s('path', { d: R.path(pts.slice(0, IS + 1).map((v, i) => [f.X(i), f.Y(v)])), fill: 'none', stroke: '#F07A5F', 'stroke-width': 2 }, svg);
    R.s('path', { d: R.path(pts.slice(IS).map((v, i) => [f.X(IS + i), f.Y(v)])), fill: 'none', stroke: '#9ED3DC', 'stroke-width': 2 }, svg);
    const a = R.s('text', { x: f.X(IS * 0.04), y: f.m.t + 12 }, svg); a.textContent = 'in-sample: picked';
    const b = R.s('text', { x: f.X(IS) + 6, y: f.m.t + 12 }, svg); b.textContent = 'out of sample: tested';
  }
  let pboTimer = null; const pboCache = new Map();
  function update() {
    const { sd, bestIdx } = drawCurve(), k = Math.sqrt(ANN);
    drawScatter(bestIdx); drawEquity(bestIdx);
    const sr = W.isS[bestIdx], sr0 = expMax(sd, N), [sk, ku] = moments(W.R1[bestIdx], 0, IS);
    $('bt-n-o').textContent = N.toLocaleString();
    $('bt-best').textContent = fmt(sr * k); $('bt-exp').textContent = fmt(sr0 * k); $('bt-oos').textContent = fmt(W.ooS[bestIdx] * k);
    $('bt-dsr').textContent = N < 2 ? '—' : Math.round(100 * dsr(sr, sr0, IS, sk, ku)) + '%';
    $('bt-rule').textContent = W.rules[bestIdx];
    clearTimeout(pboTimer);
    if (N < 4) { $('bt-pbo').textContent = '—'; return; }
    const key = seed + ':' + N;
    if (pboCache.has(key)) { $('bt-pbo').textContent = pboCache.get(key); return; }
    $('bt-pbo').textContent = '…';
    pboTimer = setTimeout(async () => { const p = await pbo(N); if (p !== null) { const t = Math.round(100 * p) + '%'; pboCache.set(key, t); $('bt-pbo').textContent = t; } }, 120);
  }
  const sl = $('bt-n'); const fromSlider = () => Math.max(1, Math.round(Math.pow(10, (sl.value / 100) * 3)));
  sl.addEventListener('input', () => { N = fromSlider(); if (W) update(); });
  $('bt-reseed').addEventListener('click', async () => { seed += 1; $('bt-seed').textContent = seed; $('bt-reseed').disabled = true; W = await build(seed); $('bt-reseed').disabled = false; update(); });
  W = await build(seed); N = fromSlider(); $('bt-seed').textContent = seed; update();
  addEventListener('resize', () => { if (W) update(); });

  // --- Part 2: public data, precomputed by research/scripts/backtest_public.py
  const P = await (await fetch('/research/data/backtest-public.json')).json();
  let asset = 'btc', cost = '0';
  function drawPublic() {
    const A = P.assets[asset], C = A.costs[cost], svg = $('pb-scatter');
    const all = C.is.concat(C.oos, [A.buy_hold.oos]); const lo = Math.floor(Math.min(...all, 0) * 2) / 2 - 0.25, hi = Math.ceil(Math.max(...all) * 2) / 2 + 0.25;
    const ticks = []; for (let v = Math.ceil(lo * 2) / 2; v <= hi; v += 0.5) ticks.push(Math.round(v * 10) / 10);
    const f = R.frame(svg, { x: [lo, hi], y: [lo, hi], yt: ticks, xt: ticks, xl: 'in-sample Sharpe →' });
    R.s('line', { x1: f.X(lo), y1: f.Y(lo), x2: f.X(hi), y2: f.Y(hi), stroke: 'rgba(244,240,230,0.25)', 'stroke-dasharray': '3 4' }, svg);
    R.s('line', { x1: f.X(lo), x2: f.X(hi), y1: f.Y(A.buy_hold.oos), y2: f.Y(A.buy_hold.oos), stroke: 'rgba(228,183,190,0.7)', 'stroke-dasharray': '6 4' }, svg);
    const bh = R.s('text', { x: f.X(hi) - 4, y: f.Y(A.buy_hold.oos) - 6, 'text-anchor': 'end', fill: '#E4B7BE' }, svg); bh.textContent = `buy and hold, out of sample: ${fmt(A.buy_hold.oos)}`;
    const yl = R.s('text', { x: f.m.l + 4, y: f.m.t + 10 }, svg); yl.textContent = '↑ out-of-sample';
    const tip = $('pb-tip'), host = svg.parentNode;
    C.is.forEach((v, j) => {
      const b = j === C.best, c = R.s('circle', { cx: f.X(v), cy: f.Y(C.oos[j]), r: b ? 7 : 4.5, fill: b ? '#F07A5F' : 'rgba(158,211,220,0.7)', stroke: '#0E0F13', tabindex: 0, 'aria-label': `${A.rules[j]}: in-sample ${v.toFixed(2)}, out-of-sample ${C.oos[j].toFixed(2)}` }, svg);
      const on = () => { const bb = c.getBoundingClientRect(), h = host.getBoundingClientRect(); R.tip(tip, host, bb.left - h.left, bb.top - h.top, `<span class="tip__h">${A.rules[j]}</span>In-sample <b>${fmt(v)}</b> · out of sample <b>${fmt(C.oos[j])}</b><br><small>${A.avg_trades_per_year[A.rules[j]]} position changes a year</small>`); };
      c.addEventListener('pointerenter', on); c.addEventListener('focus', on); c.addEventListener('click', on);
      c.addEventListener('pointerleave', () => tip.classList.remove('on')); c.addEventListener('blur', () => tip.classList.remove('on'));
    });
    $('pb-rule').textContent = C.best_name; $('pb-is').textContent = fmt(C.best_is); $('pb-oos').textContent = fmt(C.best_oos);
    $('pb-rank').textContent = `${C.best_oos_rank} of ${A.n_rules}`; $('pb-exp').textContent = fmt(C.expected_max_is_null);
    $('pb-dsr').textContent = (100 * C.dsr).toFixed(1) + '%'; $('pb-pbo').textContent = Math.round(100 * C.pbo) + '%';
    $('pb-bh').textContent = `${fmt(A.buy_hold.is)} → ${fmt(A.buy_hold.oos)}`;
    $('pb-span').textContent = `In-sample ${A.in_sample[0]} to ${A.in_sample[1]} · out of sample ${A.out_of_sample[0]} to ${A.out_of_sample[1]}`;
  }
  R.seg($('pb-asset'), (v) => { asset = v; drawPublic(); });
  R.seg($('pb-cost'), (v) => { cost = v; drawPublic(); });
  drawPublic(); addEventListener('resize', drawPublic);
})();
